import pytest
from fastapi.testclient import TestClient

from app import config, db, jobs, main, net, research, retrieval


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    monkeypatch.setattr(config, "MEDIA_DIR", tmp_path / "media")
    monkeypatch.setenv("GOOGLE_API_KEY", "test")
    monkeypatch.setenv("TAVILY_API_KEY", "test")
    monkeypatch.setattr(jobs, "submit", lambda *args: None)  # no real AI calls
    with TestClient(main.app) as test_client:
        yield test_client


def test_create_and_list_a_research_brief(client):
    brief_id = client.post("/api/briefs/research", json={"topic": "Solid state batteries"}).json()["id"]
    assert client.get("/api/briefs").json()[0]["id"] == brief_id
    assert client.get(f"/api/briefs/{brief_id}").json()["status"] == "queued"


def test_missing_key_is_explained(client, monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "")
    response = client.post("/api/briefs/research", json={"topic": "Anything"})
    assert response.status_code == 400
    assert "TAVILY_API_KEY" in response.json()["detail"]


def test_rejects_bad_input(client):
    assert client.post("/api/briefs/link", json={"url": "file:///etc/passwd"}).status_code == 422
    upload = client.post("/api/briefs/upload", files={"file": ("notes.exe", b"x")})
    assert upload.status_code == 415


def test_upload_ignores_the_client_path(client):
    brief_id = client.post("/api/briefs/upload", files={"file": ("../../evil.mp3", b"x")}).json()["id"]
    assert (config.MEDIA_DIR / brief_id / "upload.mp3").exists()


def test_cannot_ask_before_a_brief_is_done(client):
    brief_id = db.create_brief("research", "t", "t")
    response = client.post(f"/api/briefs/{brief_id}/questions", json={"question": "Why?"})
    assert response.status_code == 409


def test_failed_job_records_the_reason(client, monkeypatch):
    def explode(*args):
        raise RuntimeError("search service is down")

    monkeypatch.setattr(research, "run", explode)
    brief_id = db.create_brief("research", "t", "t")
    jobs.run(brief_id)
    brief = db.get_brief(brief_id)
    assert (brief["status"], brief["error"]) == ("failed", "search service is down")


@pytest.mark.parametrize(
    "url",
    ["http://127.0.0.1:8000", "http://192.168.1.1", "http://169.254.169.254", "ftp://example.com"],
)
def test_private_addresses_are_blocked(url):
    assert not net.is_public_url(url)


def test_transcript_passages_keep_timestamps():
    segments = [{"start": i * 60.0, "text": "word " * 80} for i in range(4)]
    assert [p["label"] for p in retrieval.passages_from_segments(segments)] == ["0:00", "2:00"]
    assert retrieval.timestamp(3725) == "1:02:05"


def test_read_pages_are_cited_first():
    results = [{"url": u, "title": u, "snippet": "s"} for u in ("a", "b")]
    sources = research.number_sources(results, {"b": "full text"})
    assert [(s["n"], s["url"], s["read"]) for s in sources] == [(1, "b", True), (2, "a", False)]


def test_grouped_citations_are_recognised():
    assert retrieval.cited_numbers("Yes [1, 3] and no [4].") == {1, 3, 4}


def test_a_failed_review_keeps_the_report(monkeypatch):
    def busy(_):
        raise RuntimeError("503 UNAVAILABLE")

    monkeypatch.setattr(research, "search", lambda *a: [{"url": "a", "title": "A", "snippet": "s"}])
    monkeypatch.setattr(research, "read", lambda *a: {})
    monkeypatch.setattr(research, "write", lambda *a: "report")
    monkeypatch.setattr(research, "review", busy)
    result = research.run("topic", lambda *a: None)
    assert (result["report"], result["review"]) == ("report", None)


def test_other_websites_cannot_post(client):
    response = client.post(
        "/api/briefs/research", json={"topic": "Anything"}, headers={"Origin": "https://evil.example"}
    )
    assert response.status_code == 403


def test_low_review_score_retries_writer_up_to_three_times(monkeypatch):
    writes = []

    def fake_write(topic, sources, feedback=None):
        writes.append(feedback)
        return f"draft-{len(writes)}"

    def low_review(_):
        return research.Review(score=5, strengths=[], improvements=["Add numbers"], verdict="Needs detail")

    monkeypatch.setattr(research, "search", lambda *a: [{"url": "a", "title": "A", "snippet": "s"}])
    monkeypatch.setattr(research, "read", lambda *a: {})
    monkeypatch.setattr(research, "write", fake_write)
    monkeypatch.setattr(research, "review", low_review)

    result = research.run("topic", lambda *a: None)
    assert len(writes) == 4  # initial draft + max 3 retries
    assert writes[0] is None
    assert all(f["improvements"] == ["Add numbers"] for f in writes[1:])
    assert result["report"] == "draft-4"


def test_good_review_score_stops_without_retry(monkeypatch):
    calls = 0

    def fake_write(*a):
        nonlocal calls
        calls += 1
        return "solid-report"

    monkeypatch.setattr(research, "search", lambda *a: [{"url": "a", "title": "A", "snippet": "s"}])
    monkeypatch.setattr(research, "read", lambda *a: {})
    monkeypatch.setattr(research, "write", fake_write)
    monkeypatch.setattr(
        research,
        "review",
        lambda _: research.Review(score=8, strengths=["Clear"], improvements=[], verdict="Strong"),
    )

    result = research.run("topic", lambda *a: None)
    assert calls == 1
    assert result["report"] == "solid-report"
    assert result["review"]["score"] == 8
