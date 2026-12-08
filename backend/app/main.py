import base64
import logging
import os
import secrets
import shutil
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

from fastapi import FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import config, db, jobs, retrieval, transcribe

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger(__name__)

MEDIA_TYPES = {".mp3", ".mp4", ".m4a", ".wav", ".webm", ".mkv", ".mov", ".ogg", ".flac", ".aac"}


@asynccontextmanager
async def lifespan(_: FastAPI):
    if os.getenv("RENDER") and not config.APP_PASSWORD:
        raise RuntimeError("Set APP_PASSWORD before putting the app online.")
    db.init()
    yield


app = FastAPI(title="DeepDive AI", lifespan=lifespan)
# Rejecting unknown Host headers blocks DNS-rebinding attacks.
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "127.0.0.1", "testserver", *config.ALLOWED_HOSTS],
)


def has_password(request: Request) -> bool:
    scheme, _, value = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "basic":
        return False
    try:
        password = base64.b64decode(value).decode().partition(":")[2]
    except ValueError:
        return False
    return secrets.compare_digest(password.encode(), config.APP_PASSWORD.encode())


@app.middleware("http")
async def guard(request: Request, call_next):
    # Another website must not be able to act through a signed-in browser.
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD") and origin:
        if urlparse(origin).netloc != request.headers.get("host"):
            return JSONResponse({"detail": "Cross-site request blocked."}, status_code=403)
    # The health check stays open for the hosting service.
    if config.APP_PASSWORD and request.url.path != "/api/health" and not has_password(request):
        return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="DeepDive AI"'})
    return await call_next(request)


class TopicIn(BaseModel):
    topic: str = Field(min_length=3, max_length=300)


class LinkIn(BaseModel):
    url: str = Field(pattern=r"^https?://\S+$", max_length=2000)


class QuestionIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


def require_keys(*names: str) -> None:
    missing = [n for n in names if not config.has_key(n)]
    if missing:
        raise HTTPException(400, f"Add {' and '.join(missing)} to the .env file, then restart.")


def find(brief_id: str) -> dict:
    brief = db.get_brief(brief_id)
    if brief is None:
        raise HTTPException(404, "That brief no longer exists.")
    return brief


@app.get("/api/health")
def health():
    return {
        "gemini": config.has_key("GOOGLE_API_KEY"),
        "tavily": config.has_key("TAVILY_API_KEY"),
        "transcriber": transcribe.engine(),
    }


@app.get("/api/briefs")
def list_briefs():
    return db.list_briefs()


@app.get("/api/briefs/{brief_id}")
def get_brief(brief_id: str):
    return find(brief_id)


@app.post("/api/briefs/research", status_code=202)
def create_research(body: TopicIn):
    require_keys("GOOGLE_API_KEY", "TAVILY_API_KEY")
    topic = body.topic.strip()
    brief_id = db.create_brief("research", topic, topic)
    jobs.submit(brief_id)
    return {"id": brief_id}


@app.post("/api/briefs/link", status_code=202)
def create_from_link(body: LinkIn):
    require_keys("GOOGLE_API_KEY")
    brief_id = db.create_brief("recording", body.url, body.url)
    jobs.submit(brief_id)
    return {"id": brief_id}


@app.post("/api/briefs/upload", status_code=202)
def create_from_upload(file: UploadFile = File(...)):
    require_keys("GOOGLE_API_KEY")
    name = Path(file.filename or "recording").name
    suffix = Path(name).suffix.lower()
    if suffix not in MEDIA_TYPES:
        raise HTTPException(415, "Upload an audio or video file, such as MP3, MP4, M4A or WAV.")
    if (file.size or 0) > config.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"Files can be at most {config.MAX_UPLOAD_MB} MB.")

    brief_id = db.create_brief("recording", Path(name).stem, name)
    folder = config.MEDIA_DIR / brief_id
    folder.mkdir(parents=True, exist_ok=True)
    media = folder / f"upload{suffix}"  # never use the client's file name as a path
    with media.open("wb") as target:
        shutil.copyfileobj(file.file, target)
    jobs.submit(brief_id, media)
    return {"id": brief_id}


@app.post("/api/briefs/{brief_id}/questions")
def ask(brief_id: str, body: QuestionIn):
    brief = find(brief_id)
    if brief["status"] != "done":
        raise HTTPException(409, "You can ask questions once the brief is finished.")
    require_keys("GOOGLE_API_KEY")
    try:
        text, citations = retrieval.answer(
            brief_id, brief["content"]["passages"], body.question, brief["messages"]
        )
    except Exception as exc:
        log.exception("Question failed")
        raise HTTPException(502, f"The AI service did not answer: {str(exc)[:200]}") from exc
    db.add_message(brief_id, "user", body.question)
    db.add_message(brief_id, "assistant", text, citations)
    return {"text": text, "citations": citations}


@app.delete("/api/briefs/{brief_id}", status_code=204)
def delete(brief_id: str):
    if find(brief_id)["status"] == "running":
        raise HTTPException(409, "Wait for this brief to finish before deleting it.")
    try:
        retrieval.remove(brief_id)
    except Exception:
        log.warning("Could not remove vectors for %s", brief_id, exc_info=True)
    db.delete_brief(brief_id)


if config.FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=config.FRONTEND_DIR, html=True), name="frontend")
