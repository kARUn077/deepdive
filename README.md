# DeepDive AI

**An AI research assistant that shows its work.**

Turn a research topic, meeting, or lecture into a brief you can question. Click a citation to see the source or timestamped transcript behind an answer.

**[Live demo](https://deepdive-orcin-mu.vercel.app)** · [Research example](https://deepdive-orcin-mu.vercel.app/#/brief/91bd93e7a843) · [Recording example](https://deepdive-orcin-mu.vercel.app/#/brief/08cb8bc88457) · [Run locally](#run-locally)

*Try a sample conversation and click a citation. No sign-up or API keys required for the demo.*

## What I built

- **Research.** LangGraph searches, reads, writes, and reviews a cited report.
- **Recordings.** Whisper transcribes English audio/video. Gemini extracts summaries, action items, owners, and deadlines.
- **Ask anything about a brief.** RAG retrieves relevant passages and connects answers to their evidence.

## The hardest problem I solved

**Running long AI workflows reliably on a laptop.** I used a single-worker job queue, INT8 transcription with GPU-to-CPU fallback, and saved reports before vector indexing. This keeps the UI responsive, limits concurrent memory use, and preserves completed reports if indexing fails. [Code](backend/app/jobs.py) · [Transcription](backend/app/transcribe.py)

## Where I got stuck

| Challenge | How I solved it |
| --- | --- |
| Gemini rate limits | Shared rate limiter, fallback models, bounded retries. |
| Repeated AI review loops | Minimum score of 7/10, maximum 3 rewrites. |
| Transcripts over 200K characters | Overlapping chunks, then a combined summary. |
| Linking citations to evidence | Brief-scoped vector search with passage indexes and clickable highlights. |
| Unsafe web URLs | Public-address and redirect checks. |

## What I learned

Designing AI applications means managing state, failures, and evidence throughout the workflow. My next priorities are persistent job queues, per-user access, and evaluating citation accuracy.

**Stack** · Python, FastAPI, LangGraph, Gemini, Tavily, faster-whisper, React, TypeScript, SQLite, ChromaDB

**[17 backend tests passing](backend/tests/test_app.py)**

<img src="docs/home.png" alt="DeepDive AI workspace and evidence preview" width="800" />

<details>
<summary><b>Architecture</b></summary>

```mermaid
flowchart LR
    UI[React] --> API[FastAPI]
    API -->|Queue job| Worker[Background worker]
    Worker --> Research[Web research]
    Worker --> Recording[Recording analysis]
    Research --> Save[Brief and passages]
    Recording --> Save
    Save --> DB[(SQLite)]
    Save --> Vector[(ChromaDB)]
    API --> DB
    API -->|Retrieve evidence| Vector
    API -->|Generate answers| Gemini[Gemini]
```

</details>

## Run locally

<details>
<summary><b>Setup, testing, and deployment</b></summary>

Requires Git, Python 3.11+, Node.js 22.12+, a [Gemini API key](https://aistudio.google.com/apikey), and a [Tavily API key](https://app.tavily.com) for topic research.

**Windows**

```powershell
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
.\setup.bat
```

Add your keys to `.env`, then run `.\start.bat` and open [localhost:8000](http://127.0.0.1:8000).

**macOS/Linux**

```bash
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
cp .env.example .env
```

Add your API keys to `.env`, then run:

```bash
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

The Windows setup is the verified local path. The first transcription may download the speech model.

**Development**

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend
```

Run `npm run dev` in `frontend` with the API running. Use `npm run build:demo` to build the sample-only site.

**Deployment**

On Render, build with `pip install -r requirements.txt`, configure provider keys and `DOSSIER_ALLOWED_HOSTS` / `DOSSIER_ALLOWED_ORIGINS`, and start with:

```bash
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port "$PORT" --workers 1
```

On Vercel, use `frontend` as the root. Set `DOSSIER_BACKEND_URL` to the backend HTTPS origin for live processing. Without it, the build serves saved sample briefs. Verify `/api/health` and create a test brief.

Use a persistent disk for `DOSSIER_DATA_DIR` and authenticated access for private recordings. Transcription runs on the backend, and transcripts and questions are sent to Gemini for analysis and retrieval.

</details>
