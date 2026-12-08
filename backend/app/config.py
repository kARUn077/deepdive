import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

DATA_DIR = Path(os.getenv("DOSSIER_DATA_DIR", ROOT / "data"))
MEDIA_DIR = DATA_DIR / "media"
FRONTEND_DIR = ROOT / "frontend" / "dist"

FAST_MODEL = os.getenv("FAST_MODEL", "gemini-3.5-flash-lite")
WRITER_MODEL = os.getenv("WRITER_MODEL", "gemini-3.8-flash")
# Tried in order when a model is overloaded or out of quota.
BACKUP_MODELS = os.getenv("BACKUP_MODELS", "gemini-3.1-flash-lite,gemini-3.6-flash").split(",")
EMBED_MODEL = os.getenv("EMBED_MODEL", "gemini-embedding-001")

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "large-v3-turbo")
WHISPER_CPU_MODEL = os.getenv("WHISPER_CPU_MODEL", "small.en")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "auto")

# "local" uses Whisper on this machine, "gemini" sends audio to Google, "auto" picks local if installed.
TRANSCRIBER = os.getenv("TRANSCRIBER", "auto")

# Needed only when the app is reachable by other people.
APP_PASSWORD = os.getenv("APP_PASSWORD", "")
ALLOWED_HOSTS = [
    h.strip()
    for h in f"{os.getenv('ALLOWED_HOSTS', '')},{os.getenv('RENDER_EXTERNAL_HOSTNAME', '')}".split(",")
    if h.strip()
]

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "500"))


def has_key(name: str) -> bool:
    return bool(os.getenv(name, "").strip())
