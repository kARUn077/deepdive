# DeepDive AI

**Turn long recordings and research topics into briefs you can read, question, and verify.**

Long recordings and scattered research sources are time-consuming to review. DeepDive AI turns both into structured, searchable summaries and lets users ask follow-up questions with clickable citations to web sources or timestamped transcript passages.

**[Explore the live demo](https://deepdive-orcin-mu.vercel.app)** · [Engineering challenges](#engineering-challenges) · [Run locally](#run-locally)

**Full-stack AI application** · Python, FastAPI, LangGraph, React, TypeScript, Gemini, Whisper, ChromaDB, SQLite · [17 passing backend tests](#how-i-verified-it)

## What I built

| Feature | What the user gets |
| --- | --- |
| Web research | A cited report generated from web searches, page reading, and an AI review loop. |
| Recording analysis | A summary, action items with owners and deadlines, decisions, and open questions from an English audio/video file or public video link. |
| Evidence-based Q&A | Follow-up answers using retrieval-augmented generation (RAG), with citations that open the supporting passage. |
| Brief library | Saved briefs and conversations, background job progress, and Markdown export. |

Try it in under a minute by opening a [research sample](https://deepdive-orcin-mu.vercel.app/#/brief/91bd93e7a843) or [recording sample](https://deepdive-orcin-mu.vercel.app/#/brief/08cb8bc88457). Click a citation in the saved conversation to inspect the evidence. The default hosted demo uses pre-generated briefs and requires no API keys.

## Engineering challenges

### The hardest problem I solved — reliable AI processing on a laptop

Transcription, web research, and indexing can take several minutes and involve expensive model calls. Running multiple transcription jobs in parallel can exhaust memory, and a provider failure late in the workflow can waste completed work.

I designed the processing pipeline around three decisions.

- **Keep the UI responsive.** FastAPI submits creation to a single-worker background queue and returns `202 Accepted` with a brief ID. React polls for the current stage every 1.5 seconds.
- **Bound memory use.** Whisper runs in INT8 mode and releases the model after each run. In the default automatic mode, it falls back from GPU transcription to the smaller `small.en` CPU model if needed.
- **Preserve completed work.** The worker saves generated content to SQLite before indexing into ChromaDB. On restart, interrupted jobs are marked as failed so the UI can show their actual state.

This keeps the interface responsive while limiting concurrent transcription and preserving generated reports if indexing fails. The trade-off is that brief creation is processed one job at a time. [Background jobs](backend/app/jobs.py) · [Transcription](backend/app/transcribe.py) · [Storage](backend/app/db.py)

### Where I got stuck and how I solved it

| Challenge | Solution |
| --- | --- |
| Gemini rate limits and overloaded models | Added a shared chat-model rate limiter, fallback models, and bounded retries. A failed research review keeps the existing report. [Model handling](backend/app/llm.py) |
| An AI critic repeatedly requesting rewrites | Used conditional LangGraph edges, structured review feedback, a target score of 7/10, and a maximum of three rewrites. [Research graph](backend/app/research.py) |
| Very long recording transcripts | Added chunked analysis for transcripts over 200,000 characters, with overlapping chunks combined into the final analysis. The timestamped transcript remains available for Q&A. [Recording graph](backend/app/recording.py) |
| Turning AI citations into clickable evidence | Stored each vector with a brief ID and passage index, retrieved up to five matching passages, and persisted a mapping from answer citation numbers to the passages. React opens and highlights the corresponding evidence. [Retrieval](backend/app/retrieval.py) · [Citation UI](frontend/src/Ask.tsx) |
| Safely processing user input and external pages | Added public-address checks for research URLs and redirects, checks on browser Origin headers for write requests, and server-generated upload filenames. [URL checks](backend/app/net.py) · [API](backend/app/main.py) |

## Product preview

<img src="docs/home.png" alt="DeepDive AI workspace showing recording upload, research input, and clickable evidence" width="800" />

## System architecture

```mermaid
flowchart LR
    UI[React + TypeScript] -->|Create brief| API[FastAPI]
    API -->|Queue job| Worker[Single background worker]
    Worker --> Research[LangGraph: Search, read, write, review]
    Worker --> Recording[LangGraph: Fetch, transcribe, analyse]
    Research --> Save[Save brief and passages]
    Recording --> Save
    Save --> DB[(SQLite)]
    Save --> Index[Embed passages]
    Index --> Vector[(ChromaDB)]
    UI -->|Poll status or ask| API
    API -->|Load briefs and chat| DB
    API -->|Retrieve relevant passages| Vector
    API -->|Answer with evidence| Gemini[Gemini]
```

| Layer | Technology | Design decision |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | A responsive workspace with citation navigation and progress polling. |
| API and jobs | FastAPI, Python, Uvicorn | Keep long AI workflows outside the request lifecycle. |
| Orchestration | LangGraph, LangChain | Represent workflows as stateful graphs with conditional routing and bounded review loops. |
| AI and research | Gemini, Tavily, BeautifulSoup | Search and extract source text before report generation. |
| Audio processing | faster-whisper, yt-dlp | Transcribe on the backend machine, with CPU and GPU support. |
| Persistence and RAG | SQLite, ChromaDB, Gemini embeddings | Persist stable briefs and chat history in SQLite and search evidence by semantic similarity in ChromaDB. |

## How I verified it

**17 backend test cases passing.** The automated suite checks input validation, upload paths, private-address blocking, citation parsing, transcript timestamps, job failure handling, and the research graph's review and retry behavior. Provider responses are mocked for the workflow tests.

[Backend test suite](backend/tests/test_app.py) · [Interactive sample briefs](https://deepdive-orcin-mu.vercel.app)

## What I learned and what I would improve

Building this project taught me that reliable AI workflows require explicit job states, bounded retries, and a way to recover completed work. I also learned how to preserve source provenance through text chunking, vector search, generated citations, and the UI.

The current design is intended for a personal workspace with a shared library and one creation worker. These are the next improvements I would make.

- **Reliable job execution at scale.** Introduce a durable queue so jobs can survive backend restarts and run on separate workers.
- **Multi-user access.** Add authentication and per-user ownership of briefs and vectors before supporting private recordings in a shared hosted environment.
- **Measure AI quality.** Evaluate retrieval relevance and whether cited passages support the generated answers, then expand integration tests for transcription and retrieval.

## Run locally

You need Git, Python 3.11+ and Node.js 22.12+. Get a [Gemini API key](https://aistudio.google.com/apikey) and a [Tavily API key](https://app.tavily.com) for topic research.

### Windows

```powershell
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
.\setup.bat
```

Add `GOOGLE_API_KEY` and `TAVILY_API_KEY` to `.env`, then start the app.

```powershell
.\start.bat
```

Open [DeepDive AI on localhost](http://127.0.0.1:8000).

<details>
<summary>macOS and Linux setup</summary>

```bash
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
cp .env.example .env
```

Add the keys to `.env` and run Uvicorn from the repository root.

```bash
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

</details>

The Windows setup is the verified local path. The first recording may download the speech model. The CPU path uses `small.en` by default.

## Development

Run the backend tests from the repository root.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend
```

For frontend development, run `npm run dev` from `frontend` while the API is running on port `8000`. Run `npm run build:demo` in `frontend` to generate the sample-only site in `frontend/dist-demo`.

## Deployment

<details>
<summary>Deploy on Vercel and Render</summary>

1. **Render backend.** Use the repository root, build with `pip install -r requirements.txt`, and set `GOOGLE_API_KEY` and `TAVILY_API_KEY` in the backend environment.
2. **Vercel frontend.** Use `frontend` as the root directory. For live brief creation and Q&A, set `DOSSIER_BACKEND_URL` to the backend's HTTPS origin and redeploy. Vercel forwards `/api` to Render. An unset backend URL builds the sample-only demo.
3. **Host and origin.** On Render, set `DOSSIER_ALLOWED_HOSTS` to the backend hostname and `DOSSIER_ALLOWED_ORIGINS` to the frontend's full HTTPS origin.

```bash
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port "$PORT" --workers 1
```

Check `/api/health` directly on the backend and through Vercel, then create a small brief to verify provider access and the full workflow.

Put authenticated access in front of the frontend and API before accepting private recordings. Set `DOSSIER_DATA_DIR` to a persistent disk mount to retain SQLite and ChromaDB data across restarts. [Render persistent disks](https://render.com/docs/disks) · [Vercel environment variables](https://vercel.com/docs/environment-variables)

</details>

The backend transcribes audio with Whisper and cleans up temporary media when the job exits normally or fails. Text, including transcripts and questions, is sent to Gemini for analysis and retrieval. Search queries go to Tavily. Store provider credentials in the backend environment or local `.env`.
