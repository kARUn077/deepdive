"""Runs pipelines in the background, one at a time to keep memory use low."""

import logging
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from . import config, db, recording, research, retrieval

log = logging.getLogger(__name__)
_executor = ThreadPoolExecutor(max_workers=1)


def explain(exc: Exception) -> str:
    message = str(exc) or type(exc).__name__
    if "RESOURCE_EXHAUSTED" in message:
        return "Gemini's free limit is used up. Wait a minute and try again, or try tomorrow."
    if "UNAVAILABLE" in message or "DEADLINE_EXCEEDED" in message:
        return "Google's AI service is overloaded right now. Try again in a few minutes."
    if "API_KEY_INVALID" in message or "API key not valid" in message:
        return "Gemini rejected the API key. Check GOOGLE_API_KEY in the .env file, then restart."
    return message[:500]


def submit(brief_id: str, media: Path | None = None) -> None:
    _executor.submit(run, brief_id, media)


def run(brief_id: str, media: Path | None = None) -> None:
    brief = db.get_brief(brief_id)
    if brief is None:  # deleted while queued
        return
    folder = config.MEDIA_DIR / brief_id

    def progress(stage: str, detail: str) -> None:
        db.update_brief(brief_id, stage=stage, detail=detail[:200])

    try:
        db.update_brief(brief_id, status="running")
        title = brief["title"]
        if brief["kind"] == "research":
            content = research.run(brief["source"], progress)
            passages = retrieval.passages_from_sources(content["sources"])
        else:
            folder.mkdir(parents=True, exist_ok=True)
            title, content = recording.run(brief["source"], media, folder, progress)
            passages = retrieval.passages_from_segments(content["segments"])

        content["passages"] = passages
        # Save the brief before indexing, so a failed index never loses the report.
        db.update_brief(brief_id, title=title, content=content)
        progress("index", "Indexing for questions")
        retrieval.index(brief_id, passages)
        db.update_brief(brief_id, status="done", stage="", detail="")
    except Exception as exc:
        log.exception("Brief %s failed", brief_id)
        db.update_brief(brief_id, status="failed", error=explain(exc))
    finally:
        shutil.rmtree(folder, ignore_errors=True)  # recordings are not kept
