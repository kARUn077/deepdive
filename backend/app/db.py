"""SQLite storage. A brief is one row; its generated content is a JSON document."""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS briefs (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brief_id TEXT NOT NULL,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    citations TEXT NOT NULL DEFAULT '[]'
);
"""


@contextmanager
def connect():
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(config.DATA_DIR / "dossier.db", timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init() -> None:
    with connect() as conn:
        conn.executescript(SCHEMA)
        # Jobs run in-process, so anything unfinished at startup can never finish.
        conn.execute(
            "UPDATE briefs SET status='failed', error='The app stopped while this was running.' "
            "WHERE status IN ('queued', 'running')"
        )


def create_brief(kind: str, title: str, source: str) -> str:
    brief_id = uuid.uuid4().hex[:12]
    with connect() as conn:
        conn.execute(
            "INSERT INTO briefs (id, kind, title, source, status, created_at) VALUES (?,?,?,?,?,?)",
            (brief_id, kind, title[:200], source, "queued", datetime.now(timezone.utc).isoformat()),
        )
    return brief_id


def update_brief(brief_id: str, **fields) -> None:
    if "content" in fields:
        fields["content"] = json.dumps(fields["content"])
    columns = ", ".join(f"{name}=?" for name in fields)  # names come from our code only
    with connect() as conn:
        conn.execute(f"UPDATE briefs SET {columns} WHERE id=?", (*fields.values(), brief_id))


def list_briefs() -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT id, kind, title, status, created_at FROM briefs ORDER BY created_at DESC"
        ).fetchall()
    return [dict(row) for row in rows]


def get_brief(brief_id: str) -> dict | None:
    with connect() as conn:
        row = conn.execute("SELECT * FROM briefs WHERE id=?", (brief_id,)).fetchone()
        if row is None:
            return None
        messages = conn.execute(
            "SELECT role, text, citations FROM messages WHERE brief_id=? ORDER BY id", (brief_id,)
        ).fetchall()
    brief = dict(row)
    brief["content"] = json.loads(brief["content"])
    brief["messages"] = [{**dict(m), "citations": json.loads(m["citations"])} for m in messages]
    return brief


def add_message(brief_id: str, role: str, text: str, citations: list | None = None) -> None:
    with connect() as conn:
        conn.execute(
            "INSERT INTO messages (brief_id, role, text, citations) VALUES (?,?,?,?)",
            (brief_id, role, text, json.dumps(citations or [])),
        )


def delete_brief(brief_id: str) -> None:
    with connect() as conn:
        conn.execute("DELETE FROM messages WHERE brief_id=?", (brief_id,))
        conn.execute("DELETE FROM briefs WHERE id=?", (brief_id,))
