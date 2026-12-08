"""English speech-to-text: local faster-whisper, or Gemini where there is no GPU."""

import gc
import logging
import os
import sys
import time
from importlib.util import find_spec
from pathlib import Path
from typing import Callable

from pydantic import BaseModel

from . import config

log = logging.getLogger(__name__)


def _add_cuda_dlls() -> None:
    """Make the pip-installed NVIDIA libraries visible to CTranslate2 on Windows."""
    if sys.platform != "win32":
        return
    nvidia = Path(sys.prefix) / "Lib" / "site-packages" / "nvidia"
    for folder in nvidia.glob("*/bin"):
        os.add_dll_directory(str(folder))
        os.environ["PATH"] = f"{folder}{os.pathsep}{os.environ['PATH']}"


def _attempts() -> list[tuple[str, str]]:
    """(device, model) pairs to try, in order."""
    gpu = ("cuda", config.WHISPER_MODEL)
    cpu = ("cpu", config.WHISPER_CPU_MODEL)
    return {"cuda": [gpu], "cpu": [cpu]}.get(config.WHISPER_DEVICE, [gpu, cpu])


def _run(path: str, device: str, model_name: str, on_progress: Callable[[str], None]) -> list[dict]:
    from faster_whisper import WhisperModel

    where = "GPU" if device == "cuda" else "CPU"
    on_progress(f"Loading {model_name} on {where}")
    # int8 keeps the turbo model around 1.5 GB and avoids float16 problems on GTX 16xx cards.
    model = WhisperModel(model_name, device=device, compute_type="int8")
    try:
        segments, info = model.transcribe(path, language="en", vad_filter=True, beam_size=5)
        out = []
        for segment in segments:  # lazy: transcription happens while iterating
            out.append({"start": round(segment.start, 1), "text": segment.text.strip()})
            if info.duration:
                done = min(99, int(segment.end / info.duration * 100))
                on_progress(f"Transcribed {done}% on {where}")
        return out
    finally:
        del model
        gc.collect()  # free GPU and system memory between jobs


class Segment(BaseModel):
    start: int  # seconds from the beginning
    text: str


MIME_TYPES = {
    ".mp3": "audio/mp3", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac",
    ".ogg": "audio/ogg", ".flac": "audio/flac", ".webm": "audio/webm", ".mp4": "video/mp4",
    ".mov": "video/quicktime", ".mkv": "video/x-matroska",
}


def engine() -> str:
    if config.TRANSCRIBER in ("local", "gemini"):
        return config.TRANSCRIBER
    return "local" if find_spec("faster_whisper") else "gemini"


def _gemini(path: str, on_progress: Callable[[str], None]) -> list[dict]:
    from google import genai
    from google.genai import types

    client = genai.Client()
    on_progress("Sending the audio to Gemini")
    mime = MIME_TYPES.get(Path(path).suffix.lower(), "audio/mp4")
    audio = client.files.upload(file=path, config={"mime_type": mime})
    try:
        while audio.state and audio.state.name == "PROCESSING":
            time.sleep(3)
            audio = client.files.get(name=audio.name)

        on_progress("Gemini is transcribing")
        settings = types.GenerateContentConfig(
            response_mime_type="application/json", response_schema=list[Segment]
        )
        prompt = (
            "Transcribe the speech word for word in English, in segments of one to three "
            "sentences. start is the segment's position in seconds. Return an empty list if "
            "there is no speech."
        )
        models = [config.FAST_MODEL, *config.BACKUP_MODELS]
        for index, model in enumerate(models):
            try:
                response = client.models.generate_content(
                    model=model, contents=[audio, prompt], config=settings
                )
                if response.parsed is None:
                    raise RuntimeError("The transcript was cut off. Try a shorter recording.")
                return [{"start": s.start, "text": s.text.strip()} for s in response.parsed]
            except Exception:
                if index == len(models) - 1:
                    raise
                log.warning("Transcription with %s failed, trying the next model", model, exc_info=True)
        return []
    finally:
        client.files.delete(name=audio.name)  # do not leave the recording on Google's side


def transcribe(path: str, on_progress: Callable[[str], None]) -> list[dict]:
    if engine() == "gemini":
        return _gemini(path, on_progress)
    _add_cuda_dlls()
    attempts = _attempts()
    for index, (device, model_name) in enumerate(attempts):
        try:
            return _run(path, device, model_name, on_progress)
        except Exception:
            if index == len(attempts) - 1:
                raise
            log.warning("Transcription on %s failed, trying the next option", device, exc_info=True)
    return []
