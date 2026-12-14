"""Local English speech-to-text with faster-whisper."""

import gc
import logging
import os
import sys
from pathlib import Path
from typing import Callable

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


def transcribe(path: str, on_progress: Callable[[str], None]) -> list[dict]:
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
