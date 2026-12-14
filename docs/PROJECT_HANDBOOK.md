# DeepDive AI (`dossier`) — Simple, Step-by-Step Developer Handbook

## Quick Start: Interview Summary

### Interview Summary: What Does This Project Do?

*(30-second spoken answer)*

> "I built **DeepDive AI**, a full-stack web app that turns long research topics or audio/video recordings into clean, structured summaries—called **briefs**—with a Q&A chat where every answer links straight back to the exact source page or video timestamp.
>
> For **topics**, it runs a 4-step AI flow: search the web with Tavily, safely read the top pages, write a cited report, and run a critic review that scores the draft. For **recordings**, it transcribes English speech using `faster-whisper` (`large-v3-turbo`), then pulls out a summary, action items, decisions, and open questions. Everything is saved in SQLite and indexed in ChromaDB so you can ask follow-up questions with clickable source citations."

### Interview Summary: What Was My Contribution?



1. **Built the Two AI Pipelines (Backend Logic):**
   - **Topic Research (`backend/app/research.py`):** Connected 4 stages (`search` -> `read` -> `write` -> `review`) using LangChain and Gemini, with backup code so a failed agent or review never loses the report.
   - **Speech Transcription & Analysis (`backend/app/recording.py`, `backend/app/transcribe.py`):** Added `yt-dlp` link downloading, speech-to-text with `faster-whisper` (`large-v3-turbo`), and chunked summarization for recordings over 3–4 hours (`> 200,000` characters).
2. **Built Grounded Q&A & Storage (`backend/app/db.py`, `backend/app/retrieval.py`):**
   - Designed the SQLite tables (`briefs`, `messages`) and ChromaDB vector indexing (`gemini-embedding-001`) so every chat answer maps its citations back to exact passages or timestamps.
   - Added startup crash recovery in `db.init()` so interrupted jobs get marked `failed` cleanly.
3. **Solved Memory, Rate-Limit & Security Problems (`jobs.py`, `llm.py`, `net.py`, `main.py`):**
   - Used a 1-worker background queue (`ThreadPoolExecutor(max_workers=1)`) and freed Whisper from memory after each job so a normal laptop doesn't run out of RAM.
   - Added a shared Gemini rate limiter + fallback model chain in `llm.py` to handle free-tier limits.
   - Protected the local server with `TrustedHostMiddleware`, cross-site `Origin` checks, safe upload file naming, and SSRF protection (`net.is_public_url`) that blocks private/local IP addresses.
4. **Built the React UI, Tests & Hosted Demo (`frontend/src/`, `backend/tests/test_app.py`):**
   - Built the React + TypeScript interface with live progress polling (audio wave and time-left estimate in `Progress.tsx`), clickable citation evidence highlighting (`Prose.tsx`), Markdown export, and a static read-only demo build for Vercel (`api.ts`, `demo.json`).
   - Wrote 15 automated backend tests in `backend/tests/test_app.py` covering API checks, SSRF blocking, citation parsing, and failure recovery.

---

## PART 1: The Basics & Big Picture (For Someone Brand New to This Repo)

### 1.1 What This App Does (In Plain English)

**DeepDive AI** is a personal desktop web app that turns long, messy material into a clean, easy-to-read summary page called a **brief**. After it makes the brief, you can ask questions about it in a chat box—and every answer shows clickable source numbers that jump straight to the exact paragraph or timestamp it came from.

It handles two kinds of input:
1. **A Topic ("From a topic"):** You type a question or topic (like *"How do solid state batteries differ from lithium ion?"*). Four AI helpers work one after another:
   - **Search** runs web searches using Tavily.
   - **Read** picks up to 4 good web pages and reads their text (while blocking unsafe local/private addresses).
   - **Write** writes a Markdown report with numbered source citations.
   - **Review** grades the draft from `0` to `10` and lists good points and things to fix.
2. **A Recording ("From a recording"):** You paste a public video link (like YouTube) or drop in an audio/video file (`.mp3`, `.mp4`, `.m4a`, `.wav`, etc.).
   - The app turns the English speech into text **right on your own computer** using `faster-whisper`, so your audio file is never sent to any AI server.
   - Then it sends the text to Gemini to pull out a summary, a to-do list (`action_items` with owner and deadline), `decisions`, and `open_questions`.
   - As soon as it finishes (or fails), it deletes the audio file from disk.

**Who uses it?**
- **Local user:** One person running it on their own computer at `http://127.0.0.1:8000` (using `start.bat` or `uvicorn`). There are no user accounts or logins.
- **Online Demo:** When built with `npm run build:demo` (used by `frontend/vercel.json`), the site runs as a read-only demo on Vercel using saved samples from `frontend/src/demo.json` with no backend server.

**What happens before and after it runs?**
- **Before:** You install Python 3.11+, Node.js 22+, build the frontend (`frontend/dist`), and put your `GOOGLE_API_KEY` (and `TAVILY_API_KEY` for topic research) inside `.env`.
- **After:** Your briefs, reports, transcripts, and chat messages are saved in a local SQLite file (`data/dossier.db`). Searchable text chunks are saved as vector numbers in ChromaDB (`data/vectors/`). Temporary audio files in `data/media/<brief_id>/` are deleted right after the job ends.

---

### 1.2 Word List (Every Project Term Explained Simply)

| Word in Code | What It Means in Plain English | Where You See It |
| --- | --- | --- |
| **Brief** | One finished (or in-progress) report or recording breakdown, along with its chat history. | `backend/app/db.py` (`briefs` table), `frontend/src/api.ts` (`Brief`, `BriefSummary`) |
| **Kind** | Which type of brief it is: `"research"` (web topic) or `"recording"` (video link or uploaded file). | `db.py` (`kind`), `jobs.py:41`, `api.ts:1` |
| **Status** | Where the background job is in its life: `"queued"` (waiting), `"running"` (working now), `"done"` (ready), or `"failed"` (hit an error). | `db.py`, `jobs.py`, `api.ts:2` |
| **Stage / Detail** | The smaller step happening right now while `status` is `"running"`. Research uses `search`, `read`, `write`, `review`, `index`. Recording uses `fetch`, `transcribe`, `analyse`, `index`. | `jobs.py:35-36`, `research.py`, `recording.py`, `Progress.tsx:4-18` |
| **Passage** | A small ~700-letter piece of the original source (`{"label", "url", "text"}`). For recordings, `label` is a timestamp like `"12:04"`. For research, `label` is the web page title. Used for search + shown in the `Passages` / `Transcript` tab. | `retrieval.py:24-47`, `api.ts:12-16`, `BriefView.tsx:288-297` |
| **Segment** | One spoken line from Whisper with its start time in seconds: `{"start": 12.4, "text": "..."}`. | `transcribe.py:43`, `recording.py:86`, `retrieval.py:24-37` |
| **Source** | One web result in a research brief: `{"n": 1, "url": "...", "title": "...", "read": True/False, "text": "..."}`. Full pages that were opened (`read=True`) are numbered first, up to 8 total. | `research.py:120-134`, `api.ts:29-34` |
| **Citation** | A numbered tag in AI text (like footnote numbers). Clicking it in a Report jumps to `Sources`; clicking it in Ask chat jumps to the exact `Passage` or `Transcript` line. | `retrieval.py:49-52, 83`, `Prose.tsx:4-11`, `Ask.tsx:64-67` |
| **Review** | The critic AI's grade (`score` 0–10, `strengths`, `improvements`, `verdict`) for a research report. Can be `None` if the critic call fails. | `research.py:26-30, 153-158, 174-178`, `BriefView.tsx:218-233` |
| **Analysis** | The structured output pulled from a recording transcript (`title`, `summary`, `action_items`, `decisions`, `open_questions`). | `recording.py:17-28, 49-69` |
| **ActionItem** | One task from a recording: `{"task": "...", "owner": "...", "deadline": "..."}`. | `recording.py:17-20`, `BriefView.tsx:259-277` |
| **Fast / Writer / Backup Models** | Which Gemini models to try first and which backups to fall back to if Google is busy or out of free quota. | `config.py:13-17`, `llm.py:19-34` |
| **Evidence Tab** | The tab holding `passages`: named `"Passages"` for topic research and `"Transcript"` for recordings. | `BriefView.tsx:79, 288-297` |
| **Demo Mode (`DEMO`)** | A build flag (`import.meta.env.MODE === "demo"`) that turns off server calls and loads saved examples from `demo.json`. | `api.ts:93-131`, `frontend/package.json:8` |

---

### 1.3 Tools & Libraries Used

#### Core Stack
- **Backend:** Python 3.11+ (tested on `3.11.9`), FastAPI, Uvicorn (`127.0.0.1:8000`).
- **Frontend:** React 19, TypeScript, Vite, plain CSS (`styles.css`).
- **Storage:** SQLite (`sqlite3`) for briefs and messages + ChromaDB (`data/vectors/`) for vector search.
- **Testing:** `pytest` + `httpx` (used by FastAPI `TestClient`).

#### Python Packages (`requirements.txt`, `requirements-dev.txt`, `requirements-gpu.txt`)

| Package | What It Does Here | Files That Import It |
| --- | --- | --- |
| `fastapi` | Runs the web API routes, file uploads (`UploadFile`), HTTP errors, startup hook, and serves the built frontend | `backend/app/main.py`, `backend/tests/test_app.py` (`TestClient`) |
| `uvicorn` | Web server that runs FastAPI | Started by `start.bat` and `README.md` |
| `python-multipart` | Lets FastAPI read uploaded audio/video form data | Used under the hood by `main.py:103` |
| `python-dotenv` | Reads `.env` into environment variables when the app loads | `backend/app/config.py:4, 7` |
| `langchain` | Runs the Search/Reader AI agents (`create_agent`, `@tool`, `ModelFallbackMiddleware`), rate limiter (`InMemoryRateLimiter`), and prompt chains | `llm.py`, `research.py`, `recording.py`, `retrieval.py` |
| `langchain-google-genai` | Connects to Google Gemini chat models and `gemini-embedding-001` | `backend/app/llm.py:5` |
| `langchain-chroma` | Saves and searches passage vectors in `data/vectors/` | `backend/app/retrieval.py:6` |
| `langchain-text-splitters` | Cuts long text into smaller overlapping pieces (`RecursiveCharacterTextSplitter`) | `recording.py:7`, `retrieval.py:10` |
| `tavily-python` | Searches the web for the Search agent | `backend/app/research.py:15` |
| `beautifulsoup4` | Cleans HTML pages by removing menus, scripts, footers, and forms | `backend/app/research.py:7` |
| `requests` | Downloads web pages one hop at a time (`allow_redirects=False`) so each redirect can be safety-checked | `backend/app/net.py:7` |
| `faster-whisper` | Turns English speech into text locally (`int8` mode, voice filter) without PyTorch | `backend/app/transcribe.py:33` (imported inside `_run`) |
| `yt-dlp[default]` | Downloads the best audio track from YouTube and other public video links (uses Node.js for YouTube) | `backend/app/recording.py:33` (imported inside `download`) |
| `pytest`, `httpx` | Runs backend tests and fake HTTP calls (`requirements-dev.txt`) | `backend/tests/test_app.py` |
| `nvidia-cublas-cu12`, `nvidia-cudnn-cu12==9.*` | Optional NVIDIA GPU libraries for faster transcription (`requirements-gpu.txt`) | Loaded on Windows in `transcribe.py:19-22` |
| *(Pulled in automatically: `pydantic`, `starlette`, `langgraph`)* | Validates inputs/AI outputs (`BaseModel`), host checks (`TrustedHostMiddleware`), and catches `GraphRecursionError` | `main.py`, `research.py`, `recording.py` |

#### Frontend Packages (`frontend/package.json`)

| Package | What It Does Here | Files That Import It |
| --- | --- | --- |
| `react`, `react-dom` | Builds all UI components and hooks | All `.tsx` files in `frontend/src/` |
| `react-markdown` | Turns Markdown into safe HTML, blocks `<img>` tags, and turns numbered citations into clickable buttons | `frontend/src/Prose.tsx:1` |
| `lucide-react` | Simple SVG icons (globe, sound wave, upload, trash, arrow, etc.) | `App.tsx`, `NewBrief.tsx`, `BriefView.tsx`, `Ask.tsx`, `DemoStart.tsx` |
| `@fontsource-variable/bricolage-grotesque` | Main UI & heading font (`--ui`) | `frontend/src/main.tsx:1` |
| `@fontsource-variable/source-serif-4` | Reading font for reports and notes (`--read`) | `frontend/src/main.tsx:2` |
| `typescript`, `vite`, `@vitejs/plugin-react` | Checks types (`tsc --noEmit`), proxies `/api` during dev (`vite.config.ts`), and builds `dist/` or `dist-demo/` | `frontend/vite.config.ts`, `frontend/tsconfig.json` |

---

### 1.4 Folder Map & How Settings Are Loaded

```text
c:\Users\KIRTAN\Downloads\dossier\
├── .env                         # Your API keys & local overrides (not committed to Git)
├── .env.example                 # Example template showing all supported settings
├── .gitattributes               # Keeps Windows line endings on .bat files
├── .gitignore                   # Ignores .env, .venv/, data/, node_modules/, dist/
├── README.md                    # Setup guide and quick architecture notes
├── requirements.txt             # Python libraries needed to run the app
├── requirements-dev.txt         # Adds pytest and httpx for testing
├── requirements-gpu.txt         # Extra CUDA 12 packages for NVIDIA GPUs
├── setup.bat                    # Windows one-time setup script
├── start.bat                    # Starts uvicorn on 127.0.0.1:8000 and opens your browser
├── backend/
│   ├── app/
│   │   ├── __init__.py          # Marks backend/app as a Python package
│   │   ├── config.py            # Loads .env; holds folder paths, model names, Whisper options, MAX_UPLOAD_MB
│   │   ├── db.py                # SQLite setup, crash recovery on boot, and read/write helpers
│   │   ├── jobs.py              # Runs one background job at a time + turns errors into plain English
│   │   ├── llm.py               # Rate limiter + Gemini model/embedding builders with automatic backups
│   │   ├── main.py              # FastAPI app, security middleware, all /api/* routes, static frontend mount
│   │   ├── net.py               # Blocks private/local IP addresses (SSRF guard) when opening links
│   │   ├── recording.py         # Downloads link audio, splits giant transcripts, asks Gemini for summary & tasks
│   │   ├── research.py          # 4-step topic research: search -> read -> write -> review
│   │   ├── retrieval.py         # Chunks passages, saves/deletes in ChromaDB, answers Q&A with citations
│   │   └── transcribe.py        # Loads CUDA DLLs on Windows, runs faster-whisper (GPU then CPU fallback)
│   └── tests/
│       ├── conftest.py          # Adds backend/ to sys.path so pytest finds `app`
│       └── test_app.py          # 15 unit & API tests (fakes out real AI calls)
├── data/                        # Created at runtime (gitignored)
│   ├── dossier.db               # SQLite database (observed: 3 briefs, 4 messages)
│   ├── media/                   # Temporary audio files while a job runs (deleted when done)
│   └── vectors/                 # ChromaDB files (chroma.sqlite3 + vector index files)
├── docs/
│   ├── home.png                 # Screenshot used in README.md
│   └── PROJECT_HANDBOOK.md      # This handbook
└── frontend/
    ├── index.html               # Webpage shell that loads /src/main.tsx
    ├── package.json             # npm scripts (dev, build, build:demo) and JS packages
    ├── package-lock.json        # Locked npm versions
    ├── tsconfig.json            # Strict TypeScript settings
    ├── vercel.json              # Settings for deploying the static demo to Vercel
    ├── vite.config.ts           # Forwards /api requests to port 8000 during `npm run dev`
    ├── dist/                    # Built site served by FastAPI
    ├── dist-demo/               # Built static demo site
    └── src/
        ├── main.tsx             # Starts React, loads fonts & CSS
        ├── App.tsx              # Sidebar list + URL hash router (`#/brief/<id>`)
        ├── api.ts               # TypeScript data types + switches between real API and demo.json
        ├── NewBrief.tsx         # Home form for recording links/uploads or research topics
        ├── DemoStart.tsx        # Home screen shown in static demo mode
        ├── Example.tsx          # Interactive animated example showing how citations highlight evidence
        ├── BriefView.tsx        # Main brief page: tabs, progress polling, Download .md, Delete
        ├── Progress.tsx         # Step bar, 72-bar audio wave animation, and time-left estimate
        ├── Ask.tsx              # Right-hand Q&A chat panel
        ├── Prose.tsx            # Safe Markdown viewer (blocks images, makes citations clickable)
        ├── demo.json            # Pre-saved sample briefs for demo mode
        └── styles.css           # Blue folder + yellow highlighter design, responsive layout
```

#### How Settings & Secrets Work (`backend/app/config.py`)
1. When Python imports `config.py`, line 7 runs `load_dotenv(ROOT / ".env")`. If an environment variable is already set in your OS, that wins; otherwise it reads `.env`.
2. **Keys & Options:**
   - `GOOGLE_API_KEY`: Needed for everything (Gemini writing, summarizing, Q&A, and text embeddings).
   - `TAVILY_API_KEY`: Needed only for topic research.
   - `DOSSIER_DATA_DIR`: Optional folder path where `dossier.db`, `media/`, and `vectors/` live (defaults to `data/`).
   - `FAST_MODEL` (`gemini-3.5-flash-lite`), `WRITER_MODEL` (`gemini-3.8-flash`), `BACKUP_MODELS` (`gemini-3.1-flash-lite,gemini-3.6-flash`), `EMBED_MODEL` (`gemini-embedding-001`).
   - `WHISPER_MODEL` (`large-v3-turbo`), `WHISPER_CPU_MODEL` (`small.en`), `WHISPER_DEVICE` (`auto`, `cuda`, or `cpu`).
   - `MAX_UPLOAD_MB` (`500` by default).
3. **No Crash on Missing Keys:** The server intentionally starts up even if `.env` has blank keys. That way, the UI loads, calls `GET /api/health`, sees `false`, and shows a friendly message telling you what to add to `.env`.

---

## PART 2: Code Map & How Everything Connects

> **`[Unverified / Missing Artifact: graphify-out/]`**
> `graphify-out/` (`graph.json`, `GRAPH_REPORT.md`) and the `graphify` command are not in this repository. Instead of making up Graphify cluster numbers, every connection below comes straight from reading all 22 source files:
> - **`EXTRACTED`** = real Python `import` / TypeScript `import` / function call verified in the files.
> - **`INFERRED`** = connection over HTTP (`/api/*`), SQLite tables, ChromaDB files, or temp folders.

### 2.1 The 5 Main Groups of Files

1. **Web API & Job Runner (`backend/app/main.py`, `backend/app/jobs.py`, `backend/app/config.py`)**
   - *Job:* Accepts web requests, blocks unsafe callers, puts jobs in the single-worker queue, turns raw errors into readable messages, and serves the built React app.
2. **Storage & Q&A Search (`backend/app/db.py`, `backend/app/retrieval.py`, `backend/app/llm.py`)**
   - *Job:* Saves briefs and chat messages in SQLite, chunks text into passages, saves vectors in ChromaDB, and runs rate-limited Gemini calls with automatic fallbacks.
3. **Topic Research Pipeline (`backend/app/research.py`, `backend/app/net.py`)**
   - *Job:* Runs the 4-step web research flow (`search` -> `read` -> `write` -> `review`) using `net.fetch_public_page` so AI agents cannot read private local URLs.
4. **Recording Pipeline (`backend/app/recording.py`, `backend/app/transcribe.py`, `backend/app/net.py`)**
   - *Job:* Downloads audio from public video URLs (`yt-dlp`), runs local English Whisper transcription (`faster-whisper`), and extracts summaries and action items.
5. **Frontend Web App (`frontend/src/*.tsx`, `frontend/src/api.ts`, `frontend/src/demo.json`, `frontend/src/styles.css`)**
   - *Job:* Draws the sidebar, new-brief form, live progress bar, report/transcript tabs, clickable citations, and Q&A chat. Every screen talks to the backend through `api.ts`.

---

### 2.2 Central Files ("Hubs" Everything Depends On)

1. **`backend/app/config.py` (Most Imported File):**
   - *Imported by (`EXTRACTED`):* `db.py`, `jobs.py`, `llm.py`, `main.py`, `research.py`, `retrieval.py`, `transcribe.py`, `test_app.py` (8 files).
   - *What breaks if changed:* Renaming any setting breaks multiple pipelines at once. Tests also temporarily overwrite `config.DATA_DIR` and `config.MEDIA_DIR` at runtime.
2. **`backend/app/llm.py` (Shared AI & Rate-Limit Hub):**
   - *Imported by (`EXTRACTED`):* `research.py`, `recording.py`, `retrieval.py`.
   - *Why it matters:* It holds one shared `_limiter` (`0.2` requests/sec, burst of `4`) and cached Gemini clients. That means a background research job and a live Q&A chat question share the same speed limit.
3. **`backend/app/db.py` (Data Hub):**
   - *Imported by (`EXTRACTED`):* `main.py`, `jobs.py`, `test_app.py`.
   - *Why it matters:* Stores `content` as one JSON string. Changing any key inside `content` affects `jobs.py`, `BriefView.tsx`, `Ask.tsx`, and `demo.json`.
4. **`backend/app/jobs.py` (Single-Lane Traffic Cop):**
   - *Imports (`EXTRACTED`):* `config`, `db`, `recording`, `research`, `retrieval`.
   - *Why it matters:* `_executor = ThreadPoolExecutor(max_workers=1)` runs only **one job at a time**. While a 1-hour video is transcribing, every new brief waits in line with `status="queued"`.
5. **`frontend/src/api.ts` (Frontend Gateway):**
   - *Imported by (`EXTRACTED`):* `App.tsx`, `NewBrief.tsx`, `BriefView.tsx`, `Ask.tsx`, `Progress.tsx`, `Example.tsx`, `DemoStart.tsx` (7 files).
   - *Why it matters:* Holds all TypeScript data shapes and switches between real `/api/*` calls and `demo.json`.
6. **`frontend/src/BriefView.tsx` (Main Workspace Controller):**
   - *Imports (`EXTRACTED`):* `api.ts`, `App.tsx`, `Ask.tsx`, `Progress.tsx`, `Prose.tsx`.
   - *Why it matters:* Runs the 1.5-second refresh loop while working, manages tabs in the URL hash, downloads `.md` files, deletes briefs, and highlights clicked citations.

---

### 2.3 Full System Map (Mermaid)

Solid arrows (`-->`) are **`EXTRACTED`** code imports/calls. Dashed arrows (`-.->`) are **`INFERRED`** HTTP, file, database, or external API connections.

```mermaid
flowchart LR
  subgraph Client["Frontend (React 19 + Vite)"]
    MAIN_TSX["frontend/src/main.tsx"] -->|"EXTRACTED renders"| APP_TSX["App.tsx"]
    APP_TSX -->|"EXTRACTED renders"| NEW_BRIEF["NewBrief.tsx"]
    APP_TSX -->|"EXTRACTED renders"| DEMO_START["DemoStart.tsx"]
    APP_TSX -->|"EXTRACTED renders"| BRIEF_VIEW["BriefView.tsx"]
    NEW_BRIEF -->|"EXTRACTED"| EXAMPLE["Example.tsx"]
    BRIEF_VIEW -->|"EXTRACTED"| PROGRESS["Progress.tsx"]
    BRIEF_VIEW -->|"EXTRACTED"| PROSE["Prose.tsx"]
    BRIEF_VIEW -->|"EXTRACTED"| ASK["Ask.tsx"]
    ASK -->|"EXTRACTED"| PROSE
    APP_TSX & NEW_BRIEF & BRIEF_VIEW & ASK & DEMO_START -->|"EXTRACTED imports"| API_TS["api.ts"]
    API_TS -.->|"INFERRED (DEMO mode)"| DEMO_JSON["demo.json"]
  end

  subgraph API["FastAPI Backend (backend/app/main.py)"]
    MAIN_PY["main.py (Routes + Security)"]
    API_TS -.->|"INFERRED HTTP /api/* (Vite proxy in dev)"| MAIN_PY
    MAIN_PY -->|"EXTRACTED db.init, CRUD"| DB_PY["db.py"]
    MAIN_PY -->|"EXTRACTED jobs.submit"| JOBS_PY["jobs.py (1-worker queue)"]
    MAIN_PY -->|"EXTRACTED retrieval.answer, remove"| RETRIEVAL_PY["retrieval.py"]
    MAIN_PY -.->|"INFERRED StaticFiles '/'"| DIST_DIR["frontend/dist/"]
  end

  subgraph Pipelines["Background Work"]
    JOBS_PY -->|"EXTRACTED"| DB_PY
    JOBS_PY -->|"EXTRACTED"| RESEARCH_PY["research.py"]
    JOBS_PY -->|"EXTRACTED"| RECORDING_PY["recording.py"]
    JOBS_PY -->|"EXTRACTED index, passages"| RETRIEVAL_PY
    RESEARCH_PY -->|"EXTRACTED fetch_public_page"| NET_PY["net.py (IP Safety Check)"]
    RECORDING_PY -->|"EXTRACTED is_public_url"| NET_PY
    RECORDING_PY -->|"EXTRACTED transcribe"| TRANSCRIBE_PY["transcribe.py"]
  end

  subgraph AI_Storage["AI Services & Local Files"]
    RESEARCH_PY & RECORDING_PY & RETRIEVAL_PY -->|"EXTRACTED"| LLM_PY["llm.py (Rate Limit + Fallbacks)"]
    CONFIG_PY["config.py (.env)"] -->|"EXTRACTED used by all backend files"| MAIN_PY & DB_PY & JOBS_PY & LLM_PY & RESEARCH_PY & RECORDING_PY & RETRIEVAL_PY & TRANSCRIBE_PY
    DB_PY -.->|"INFERRED SQLite"| SQLITE[("data/dossier.db")]
    RETRIEVAL_PY -.->|"INFERRED ChromaDB"| CHROMA[("data/vectors/")]
    MAIN_PY & RECORDING_PY & JOBS_PY -.->|"INFERRED temp audio"| MEDIA_DIR[("data/media/")]
    TRANSCRIBE_PY -.->|"INFERRED local int8 model"| WHISPER["Local faster-whisper"]
    LLM_PY -.->|"INFERRED HTTPS"| GEMINI["Google Gemini API"]
    RESEARCH_PY -.->|"INFERRED HTTPS"| TAVILY["Tavily Search API"]
    NET_PY -.->|"INFERRED HTTP GET"| WEB["Public Web Pages"]
    RECORDING_PY -.->|"INFERRED yt-dlp + Node"| MEDIA_HOST["YouTube / Video Sites"]
  end
```

---

### 2.4 Code Smells, Loops & Fragile Spots

1. **Import Loops:**
   - **Backend:** Clean—zero import loops. Every file only imports lower-level helpers.
   - **Frontend (`EXTRACTED` loop):** `App.tsx` imports `NewBrief.tsx` and `BriefView.tsx`, while both `NewBrief.tsx:4` and `BriefView.tsx:4` import `openBrief` back from `App.tsx`. It works fine in JavaScript because `openBrief` is just a plain function, though moving `openBrief` into `api.ts` would remove the loop.
2. **Extra Data Saved Inside `content` JSON:**
   - `recording.py:86` saves `"segments": segments` inside `briefs.content`, even after `jobs.py:47` turns those segments into `passages`. The frontend only renders `passages` (`BriefView.tsx:288-297`) and doesn't even list `segments` in `api.ts`, so `GET /api/briefs/{id}` sends extra unused transcript data over the wire.
   - Similarly, `research.py:131` stores full scraped `text` (up to 8,000 characters per page) inside `content["sources"]`, even though the `Sources` tab only shows `n`, `url`, `title`, and `read`.
3. **File Size Check Can Be Bypassed (`main.py:109`):**
   - `if (file.size or 0) > config.MAX_UPLOAD_MB * 1024 * 1024:` checks `file.size`. If a client uploads a file without sending a part `Content-Length`, `file.size` can be `None`, so `(file.size or 0)` becomes `0` and `shutil.copyfileobj` writes the whole file anyway `[Unverified / Runtime-only]`.
4. **`@lru_cache` Singletons (`retrieval.py:55`, `llm.py:13, 36`):**
   - `retrieval.store()` caches the ChromaDB folder path on its first call. In tests (`test_app.py:9`), changing `config.DATA_DIR` only stays safe right now because none of the existing tests call `retrieval.store()`.
5. **Fragile String Matching (`INFERRED` Couplings):**
   - `Progress.tsx:39` reads percentage progress by running `brief.detail.match(/(\d+)%/)` on the exact string `"Transcribed {done}% on {where}"` built in `transcribe.py:46`.
   - `Progress.tsx:4-18` duplicates stage names (`"search"`, `"read"`, `"fetch"`, etc.) emitted by `research.py`, `recording.py`, and `jobs.py`.
   - `jobs.explain()` (`jobs.py:14-22`) checks raw error text like `"RESOURCE_EXHAUSTED"` or `"API_KEY_INVALID"` instead of specific exception classes.

---

## PART 3: Data Models, Tables & File Formats

### 3.1 Where Data Lives

DeepDive AI stores data in **three places** inside `config.DATA_DIR` (default `data/`):
1. **SQLite (`data/dossier.db`)** — holds all briefs and Q&A messages. *(Checked directly on disk: tables `briefs` and `messages`, with 3 briefs and 4 messages currently stored.)*
2. **ChromaDB (`data/vectors/`)** — stores vector embeddings (`chroma.sqlite3` + HNSW index files like `data_level0.bin`, `header.bin`, `length.bin`, `link_lists.bin`).
3. **Temp Audio Folder (`data/media/<brief_id>/`)** — holds uploaded or downloaded audio only while a job runs, then gets deleted.

#### SQLite Tables (`backend/app/db.py:11-31`)

1. **`briefs` Table**
   - `id TEXT PRIMARY KEY` — 12 random hex characters (`uuid.uuid4().hex[:12]`, `db.py:57`).
   - `kind TEXT NOT NULL` — `"research"` or `"recording"`.
   - `title TEXT NOT NULL` — Shortened to 200 chars on insert (`db.py:61`). For video links, starts out as the URL until `recording.run()` replaces it with the real title (`jobs.py:51`).
   - `source TEXT NOT NULL` — The topic text, video URL, or uploaded file name.
   - `status TEXT NOT NULL` — `"queued"`, `"running"`, `"done"`, or `"failed"`.
   - `stage TEXT NOT NULL DEFAULT ''` — Current step name (`"search"`, `"read"`, `"write"`, `"review"`, `"fetch"`, `"transcribe"`, `"analyse"`, `"index"`, or `""`).
   - `detail TEXT NOT NULL DEFAULT ''` — Short status text shown under the progress bar (max 200 chars in `jobs.py:36`).
   - `error TEXT NOT NULL DEFAULT ''` — Friendly error message if `status == "failed"`.
   - `content TEXT NOT NULL DEFAULT '{}'` — JSON text holding the brief's results:
     - *Research:* `report` (Markdown), `review` (`score`, `strengths`, `improvements`, `verdict` or `null`), `sources` (`n`, `url`, `title`, `read`, `text`), `passages` (`label`, `url`, `text`).
     - *Recording:* `summary`, `action_items` (`task`, `owner`, `deadline`), `decisions`, `open_questions`, `segments` (`start`, `text`), `passages` (`label`, `url`, `text`).
   - `created_at TEXT NOT NULL` — UTC timestamp string.

2. **`messages` Table**
   - `id INTEGER PRIMARY KEY AUTOINCREMENT` — Keeps chat messages in order.
   - `brief_id TEXT NOT NULL` — Links the message to `briefs.id`. *(Note: there is no SQL `FOREIGN KEY` rule or index in `SCHEMA`; `db.delete_brief()` deletes matching rows manually.)*
   - `role TEXT NOT NULL` — `"user"` or `"assistant"`.
   - `text TEXT NOT NULL` — The user's question or the AI's Markdown answer.
   - `citations TEXT NOT NULL DEFAULT '[]'` — JSON list of `{"n": int, "passage": int}` linking each citation number in the reply to `content["passages"][passage]`.

#### ChromaDB Collection (`backend/app/retrieval.py:55-76`)
- **Collection Name:** `"passages"` inside `data/vectors/`.
- **Embedding Model:** `gemini-embedding-001` (`llm.embeddings()`).
- **What Is Stored:** Every brief's `passages` are stored in this one shared collection with `page_content = passage["text"]` and `metadata = {"brief_id": brief_id, "i": i}` (`i` is the 0-based position inside `content["passages"]`). Searches filter by `{"brief_id": brief_id}` so briefs never mix.

#### Database Diagram

```mermaid
erDiagram
    BRIEFS ||--o{ MESSAGES : "has chat messages (via brief_id)"
    BRIEFS ||--o{ CHROMA_PASSAGES : "has vectors (metadata.brief_id)"
    BRIEFS ||--o| MEDIA_FOLDER : "temp audio (deleted when done)"

    BRIEFS {
        TEXT id PK "12-char hex ID"
        TEXT kind "research | recording"
        TEXT title "max 200 chars on insert"
        TEXT source "topic | url | filename"
        TEXT status "queued | running | done | failed"
        TEXT stage "current step"
        TEXT detail "step text (max 200)"
        TEXT error "failure reason"
        TEXT content "JSON results + passages"
        TEXT created_at "UTC ISO time"
    }

    MESSAGES {
        INTEGER id PK "AUTOINCREMENT"
        TEXT brief_id FK "matches briefs.id"
        TEXT role "user | assistant"
        TEXT text "question or reply"
        TEXT citations "JSON list of {n, passage}"
    }

    CHROMA_PASSAGES {
        TEXT id PK "Chroma UUID"
        TEXT page_content "passage text (~700 chars)"
        TEXT meta_brief_id "briefs.id filter"
        INTEGER meta_i "index in content.passages"
        BLOB embedding "gemini-embedding-001 vector"
    }

    MEDIA_FOLDER {
        PATH dir "data/media/{brief_id}/"
        FILE audio "upload.{ext} or {video_id}.{ext}"
    }
```

---

### 3.2 How Data Changes Shape Across Layers

1. **Incoming Web Requests (`backend/app/main.py`):**
   - `TopicIn`: Checks `3 <= len(topic) <= 300`, then `main.py:88` runs `.strip()`. *(Edge case: 3 spaces `"   "` passes `min_length=3` and becomes `""` after `.strip()`!)*
   - `LinkIn`: Checks regex `^https?://\S+$` (`max_length=2000`), blocking `file://` or `ftp://` with `422`. Later, `net.is_public_url()` checks that the site isn't a local/private IP.
   - `create_from_upload`: Strips folder paths using `Path(file.filename or "recording").name`, checks allowed extensions (`415`), checks `file.size` (`413`), and saves the bytes as `upload.<ext>`.
   - `QuestionIn`: Checks `1 <= len(question) <= 2000`.
2. **Gemini Outputs (`recording.py`, `research.py`, `retrieval.py`):**
   - `Analysis` (`recording.py:23-28`) and `Review` (`research.py:26-30`) use `.with_structured_output(Schema)` so Gemini returns typed Pydantic objects, which `.model_dump()` turns into plain dicts for JSON storage.
   - `research.write()` and `retrieval.answer()` return Markdown strings. `retrieval.cited_numbers()` finds every bracketed citation number in the AI's reply so only actually cited passages are saved in `messages.citations`.
3. **Browser Display (`frontend/src/Prose.tsx`):**
   - Before rendering Markdown, `linkCitations()` turns bracketed citation numbers into `#cite-...` links.
   - `react-markdown` turns `#cite-N` links into clickable `<button className="cite">` elements and blocks all `<img>` tags (`disallowedElements={["img"]}`) so outside web pages cannot load hidden tracking images.

---

## PART 4: Step-by-Step Code Walkthroughs (Every Major Flow)

*(Remember: `graphify path` is not available `[Unverified / Missing Artifact: graphify-out/]`, so every step below is traced directly from the real code.)*

### 4.1 Flow A: Topic Research (`POST /api/briefs/research`)

**Starts at:** User picks `"A topic"` in `NewBrief.tsx:85`, types ≥3 letters, clicks "Create brief" -> `api.research()` -> `main.py:85` (`create_research`).

**Step-by-step trace:**
1. **Safety checks (`main.py:29-40`):** `TrustedHostMiddleware` makes sure the `Host` header is `localhost`, `127.0.0.1`, or `testserver`. `block_other_sites` blocks any `POST` coming from a different website `Origin` (`403`).
2. **Input & key check (`main.py:86-87`):** FastAPI checks `TopicIn`, and `require_keys("GOOGLE_API_KEY", "TAVILY_API_KEY")` returns `400` if either key is empty.
3. **Save & queue (`main.py:88-91`, `db.py:56-63`, `jobs.py:25-26`):** `db.create_brief("research", topic, topic)` creates the row with `status="queued"`. `jobs.submit(brief_id)` adds `jobs.run` to `ThreadPoolExecutor(max_workers=1)`. The API returns `HTTP 202 {"id": brief_id}` right away.
4. **Open page & poll (`NewBrief.tsx:47`, `BriefView.tsx:44-54`):** The browser jumps to `#/brief/<id>` and polls `GET /api/briefs/{id}` every 1.5 seconds while `status` is `"queued"` or `"running"`.
5. **Worker starts (`jobs.py:29-43`):** Checks `db.get_brief(brief_id)` (exits early if the user deleted it while queued), sets `status="running"`, and calls `research.run(topic, progress)`.
6. **Step 1 — Search (`research.py:49-74`):** Sets `stage="search"`. Creates a Tavily `@tool web_search(query)` that saves unique results into `found` by URL (5 results per query). Runs the Gemini agent (`recursion_limit=14`). **Backup plan:** if the agent fails or finds nothing, it runs `web_search(topic)` directly. If `found` is still empty, raises an error.
7. **Step 2 — Read (`research.py:84-134`):** Sets `stage="read"`. Creates `@tool read_page(url)` (max 4 pages). Uses `net.fetch_public_page(url)` (checks public IPs on every redirect), strips HTML noise with `BeautifulSoup`, trims to `8000` characters, skips pages under `300` characters, and returns the first `2500` chars to the agent. **Backup plan:** if the agent opened 0 pages, manually reads up to 2 URLs from `results`. Then `number_sources()` puts full-read pages first, keeps up to `8` sources, and numbers them `1..8`.
8. **Step 3 — Write (`research.py:137-150`):** Sets `stage="write"`. Calls `llm.writer_model()` to write a Markdown report with `Introduction`, `Key findings`, and `Conclusion`, citing sources inline by number.
9. **Step 4 — Review (`research.py:153-158, 173-178`):** Sets `stage="review"`. Calls `llm.writer_model(Review)` for a score (`0–10`), strengths, improvements, and verdict. If the critic call fails, it catches the error and sets `review = None` so the report is still kept.
10. **Save & Index (`jobs.py:43, 49-54`, `retrieval.py:40-46, 64-70`):** Splits source texts into ~700-char `passages` (`overlap=80`), saves `content` to SQLite **before** indexing (so an embedding error never loses the report), embeds passages in batches of 64 into ChromaDB (`stage="index"`), and marks `status="done"`.

```mermaid
flowchart TD
  U["User submits topic in NewBrief.tsx"] -->|"POST /api/briefs/research"| M["main.py:create_research"]
  M --> V{"Safe Host & Origin?\nTopic 3..300 chars?\nKeys set?"}
  V -->|"No"| ERR_HTTP["400 / 403 / 422 Error"]
  V -->|"Yes"| DB_Q["db.create_brief('research', status='queued')"]
  DB_Q --> SUB["jobs.submit(brief_id) -> 202 {id}"]
  SUB -->|"ThreadPoolExecutor(1)"| RUN["jobs.run(brief_id)"]
  RUN --> EXISTS{"Still in DB?"}
  EXISTS -->|"Deleted while queued"| EXIT_DEL["Stop early"]
  EXISTS -->|"Yes"| S1["status='running' -> research.search()"]
  S1 --> S1_CHK{"Found results?"}
  S1_CHK -->|"No"| S1_FB["Backup: web_search(topic)"]
  S1_FB --> S1_EMPTY{"Still empty?"}
  S1_EMPTY -->|"Yes"| FAIL["jobs.explain -> status='failed'"]
  S1_CHK -->|"Yes"| S2["research.read() + net.fetch_public_page()"]
  S1_EMPTY -->|"No"| S2
  S2 --> S2_CHK{"Read any pages?"}
  S2_CHK -->|"No"| S2_FB["Backup: read top 2 URLs"]
  S2_CHK -->|"Yes"| NUM["number_sources() (read first, max 8)"]
  S2_FB --> NUM
  NUM --> S3["research.write() via writer_model()"]
  S3 --> S4["research.review() via writer_model(Review)"]
  S4 -->|"Error"| S4_NONE["verdict = None (keep report)"]
  S4 -->|"OK"| PASS["retrieval.passages_from_sources()"]
  S4_NONE --> PASS
  PASS --> SAVE["Save content to SQLite before indexing"]
  SAVE --> IDX["retrieval.index(batches of 64) -> ChromaDB"]
  IDX -->|"OK"| DONE["status='done', stage='', detail=''"]
  IDX -->|"Error"| FAIL
```

---

### 4.2 Flow B: Recording Link or Upload (`POST /api/briefs/link` & `/upload`)

**Starts at:** User pastes an `http(s)://` link (`api.link`) or drops an audio/video file (`api.upload`) in `NewBrief.tsx`.

**Step-by-step trace:**
1. **Input check (`main.py:94-119`):**
   - *Link:* Checks `^https?://\S+$` and `GOOGLE_API_KEY`. Saves row with `title=url` (shown in UI by `displayTitle()` as `"YouTube video"` or `"Video from <host>"` until finished) and calls `jobs.submit(brief_id)`.
   - *Upload:* Checks `GOOGLE_API_KEY`, file extension in `MEDIA_TYPES` (`415` if not audio/video), and `file.size` vs `MAX_UPLOAD_MB` (`413`). Copies bytes to `data/media/<brief_id>/upload.<ext>` (ignoring client folder paths) and calls `jobs.submit(brief_id, media)`.
2. **Download audio if link (`jobs.py:45-46`, `recording.py:31-47`):** Sets `stage="fetch"`. `recording.download()` checks `net.is_public_url(url)`, then uses `yt-dlp` (`bestaudio/best`, `noplaylist=True`, Node JS runtime) to save audio into `data/media/<brief_id>/`.
3. **Local speech-to-text (`transcribe.py:15-63`):** Sets `stage="transcribe"`. On Windows, adds NVIDIA CUDA DLL folders (`nvidia/*/bin`) if present. Tries `("cuda", "large-v3-turbo")` first, then falls back to `("cpu", "small.en")` in `int8` mode (`vad_filter=True`, `beam_size=5`). Updates `detail` with `"Transcribed X% on GPU/CPU"` so `Progress.tsx` can light up the 72-bar wave and estimate minutes left. Always runs `del model; gc.collect()` in `finally:` to free ~1.5 GB RAM/VRAM.
4. **Summary & action items (`recording.py:49-69`):** Sets `stage="analyse"`. Joins all segment text. If it's huge (`> 200,000` characters, ~3–4 hours), it first splits it into 50,000-char chunks (`overlap=500`) and summarizes each chunk with `fast_model()`. Then it asks `llm.fast_model(Analysis)` to pull out `title`, `summary`, `action_items`, `decisions`, and `open_questions`.
5. **Group by timestamp, save, index & clean up (`jobs.py:47-59`, `retrieval.py:24-37`):** Groups consecutive speech segments up to ~700 chars each, keeping the first segment's timestamp (`0:00`, `12:04`, `1:02:05`) as `label`. Saves to SQLite, indexes in ChromaDB, sets `status="done"`, and **always deletes `data/media/<brief_id>/`** in `finally:`.

```mermaid
flowchart TD
  subgraph Input
    UL["Upload File -> POST /api/briefs/upload"] --> VAL_U{"Valid ext?\n<= MAX_UPLOAD_MB?"}
    VAL_U -->|"No"| ERR415["415 / 413 Error"]
    VAL_U -->|"Yes"| SAVE_M["Save data/media/{id}/upload.{ext}"] --> Q_U["db.create_brief + jobs.submit(id, media)"]
    LK["Video Link -> POST /api/briefs/link"] --> VAL_L{"https?://\\S+ ?\nGOOGLE_API_KEY?"}
    VAL_L -->|"No"| ERR422["400 / 422 Error"]
    VAL_L -->|"Yes"| Q_L["db.create_brief + jobs.submit(id, None)"]
  end

  Q_U & Q_L --> WORK["jobs.run() -> status='running'"]
  WORK --> HAS_M{"Link (no local file)?"}
  HAS_M -->|"Yes"| PUB{"net.is_public_url(url)?"}
  PUB -->|"No"| FAIL_R["status='failed'"]
  PUB -->|"Yes"| YTDLP["yt-dlp downloads audio"]
  HAS_M -->|"No (Upload)"| WHISP["transcribe.transcribe()"]
  YTDLP --> WHISP

  WHISP --> ATT{"Try GPU large-v3-turbo\nthen CPU small.en"}
  ATT -->|"OK + has speech"| LEN{"Over 200,000 chars?"}
  ATT -->|"Empty / Failed"| FAIL_R
  LEN -->|"Yes"| MAP["Split into 50k chunks -> notes"]
  LEN -->|"No"| ANALYSE["fast_model(Analysis)"]
  MAP --> ANALYSE
  ANALYSE --> SEG["passages_from_segments(700 chars + timestamp)"]
  SEG --> DB_SAVE["db.update_brief(title, content)"]
  DB_SAVE --> CHROMA["retrieval.index() -> ChromaDB"]
  CHROMA -->|"OK"| DONE_R["status='done'"]
  CHROMA -->|"Error"| FAIL_R
  DONE_R & FAIL_R --> CLEAN["finally: delete data/media/{id}/"]
```

---

### 4.3 Flow C: Asking Questions (`POST /api/briefs/{brief_id}/questions`)

1. **Guards (`main.py:124-127`):** Checks the brief exists (`404`), `status == "done"` (`409` otherwise), and `GOOGLE_API_KEY` is set (`400`).
2. **Find top 5 passages (`retrieval.py:82`):** Searches ChromaDB for the 5 closest chunks matching `filter={"brief_id": brief_id}`.
3. **Ask Gemini (`retrieval.py:83-100`):** Formats the top 5 passages with their labels from `brief["content"]["passages"]`, passes the last 6 chat messages (`history[-6:]`), and asks `llm.fast_model()` to answer *only* from those passages and cite them by number. `cited_numbers()` keeps only the citations actually used in the answer. If Gemini fails, returns `HTTP 502` and saves nothing.
4. **Save & highlight (`main.py:135-137`, `Ask.tsx:28-29, 62-68`):** Saves the user message and assistant message to `messages`, reloads the brief in the UI, and makes every citation button clickable to scroll to and highlight (`#fff0a3`) the exact passage in `Passages` or `Transcript`.

```mermaid
flowchart TD
  Q_UI["User asks in Ask.tsx"] -->|"POST /api/briefs/{id}/questions"| Q_EP["main.py:ask()"]
  Q_EP --> Q_CHK{"Exists (404)?\nstatus == 'done' (409)?\nGOOGLE_API_KEY (400)?"}
  Q_CHK -->|"No"| Q_ERR["404 / 409 / 400"]
  Q_CHK -->|"Yes"| SIM["Chroma similarity_search(k=5, brief_id)"]
  SIM --> CTX["Format [1..5] passages + last 6 messages"]
  CTX --> GEN["llm.fast_model() | StrOutputParser()"]
  GEN -->|"Error"| ERR502["502 (nothing saved)"]
  GEN -->|"OK"| CITE["cited_numbers(text) -> keep used citations"]
  CITE --> DB_MSG["Save user + assistant messages to SQLite"]
  DB_MSG --> RET200["200 {text, citations}"]
  RET200 --> RELOAD["Ask.tsx refreshes -> renders Prose"]
  RELOAD -->|"Click citation"| JUMP["BriefView highlights & scrolls to passage"]
```

---

### 4.4 Flow D: Deleting Briefs & Restart Recovery

- **Delete (`main.py:140-148`):** Blocks deletion (`409`) only if `status == "running"`. Tries to remove vectors from ChromaDB (if that fails, logs a warning and continues), deletes matching rows from `messages` and `briefs`, and returns `204`.
- **Restart Recovery (`db.py:46-53`):** When the server boots (`lifespan` -> `db.init()`), any brief still marked `'queued'` or `'running'` is immediately marked `'failed'` with `error='The app stopped while this was running.'`, because background jobs live only in memory and don't survive a restart.

---

### 4.5 Background Tasks, Polling & Retries

- **One-by-One Queue (`jobs.py:11`):** `ThreadPoolExecutor(max_workers=1)` avoids needing Redis/Celery and prevents two Whisper models from filling up RAM.
- **Sync FastAPI Routes (`main.py`):** All API endpoints use plain `def` instead of `async def`, so FastAPI runs them on worker threads and slow file/DB/AI calls don't freeze the server.
- **UI Polling (`BriefView.tsx:50-54`):** Polls `GET /api/briefs/{id}` every `1500ms` while `queued` or `running` (no WebSockets or SSE).
- **Rate Limiting & Retries (`llm.py:10-34`):** Limits Gemini chat calls to `0.2 req/sec` (burst of `4`), with `max_retries=2`, `timeout=90`, fallback models, and `.with_retry(stop_after_attempt=2)`.

---

## PART 5: States, Lifecycles & Race Conditions

### 5.1 List of Everything That Holds State

#### A. Database State (`data/dossier.db` & `data/vectors/`)
- **`briefs.status`:** `"queued"` -> `"running"` -> `"done"` or `"failed"`. *(Briefs are permanently deleted when removed, never soft-deleted.)*
- **`briefs.stage` & `briefs.detail`:** Live step progress while `running`, reset to `""` when `done`.
- **`messages`:** Chat history (`user` and `assistant` turns) stored in order by `id`.
- **ChromaDB `"passages"`:** Vector embeddings linked back by `metadata["brief_id"]`.

#### B. Server Memory State (Backend Process)
- **`jobs._executor` (`jobs.py:11`):** Single-thread worker holding waiting jobs in RAM. Lost if the server stops.
- **`llm._limiter` (`llm.py:10`):** Shared speed limiter (`0.2` requests/sec, burst `4`) across all Gemini chat calls.
- **`llm.chat_model`, `llm.embeddings`, `retrieval.store`:** Cached with `@lru_cache` so the app doesn't recreate clients on every call.
- **Whisper Model (`transcribe.py:38, 49-50`):** Not cached—loaded for one job and freed right away (`del model; gc.collect()`) to save memory.
- **`os.environ`:** Loaded from `.env` on import (`config.py:7`). On Windows, `transcribe._add_cuda_dlls()` (`transcribe.py:22`) also adds NVIDIA DLL paths to `PATH`.

#### C. Browser State (`frontend/src/`)
- **URL Hash (`App.tsx:8-12`, `BriefView.tsx:13, 22-28`):**
  - `#/brief/<id>` picks which brief is open.
  - `#/brief/<id>/<tab>` remembers the open tab using `history.replaceState` so refreshing keeps you on the same tab.
- **React Component State:**
  - `App.tsx`: `selected`, `briefs` sidebar list, `health` (API key status). No Redux/Zustand or `localStorage` is used.
  - `NewBrief.tsx`: form inputs (`kind`, `text`, `file`, `dragging`, `error`, `sending`).
  - `BriefView.tsx`: `brief`, `error`, `tab`, `highlight`, and a `1500ms` polling timer while working.
  - `Progress.tsx`: `useMinutesLeft` keeps the starting `%` and timestamp in a `useRef` to guess minutes remaining once progress moves by `>= 2%`.
  - `Ask.tsx`: `question`, `pending` (shows the user's question right away while waiting for the reply), `error`.
  - `Example.tsx`: `active` tracks which sample bullet point the mouse/keyboard is hovering over.

---

### 5.2 State Diagrams (`stateDiagram-v2`)

#### 1. Brief Lifecycle (`db.py`, `jobs.py`, `main.py`)

```mermaid
stateDiagram-v2
    [*] --> queued : "db.create_brief() + jobs.submit()\n[POST /research | /link | /upload]"
    queued --> running : "jobs.run() starts on worker\nCheck: brief still in DB"
    queued --> deleted : "DELETE /api/briefs/{id}\nCheck: status != 'running'"
    queued --> failed : "Server restart -> db.init()\nerror='The app stopped while this was running.'"

    running --> done : "Pipeline + retrieval.index() finish\nSave content+title, clear stage/detail"
    running --> failed : "Any error in jobs.run()\njobs.explain(exc) -> error"
    running --> failed : "Server crash/restart -> db.init()\nerror='The app stopped while this was running.'"

    done --> deleted : "DELETE /api/briefs/{id}\nRemove vectors + delete DB rows"
    failed --> deleted : "DELETE /api/briefs/{id}\nRemove vectors + delete DB rows"
    deleted --> [*]
```

#### 2. Step-by-Step `stage` Values (`research.py`, `recording.py`, `jobs.py`)

```mermaid
stateDiagram-v2
    state "Topic Research (stage)" as Research {
        [*] --> search : "progress('search')"
        search --> read : "Found search results"
        read --> write : "number_sources(results, pages)"
        write --> review : "Markdown report written"
        review --> index : "Review done (or skipped if error)"
        index --> [*] : "Saved to SQLite + ChromaDB"
    }

    state "Recording (stage)" as Recording {
        [*] --> fetch : "Video link (media is None)"
        [*] --> transcribe : "Uploaded file (media saved)"
        fetch --> transcribe : "yt-dlp audio download done"
        transcribe --> analyse : "Whisper found speech segments"
        analyse --> index_rec : "Gemini built summary & action items"
        index_rec --> [*] : "Saved to SQLite + ChromaDB\nfinally: delete data/media/{id}/"
    }
```

#### 3. Ask Chat Box (`Ask.tsx`)

```mermaid
stateDiagram-v2
    state "Ask Chat State (Ask.tsx)" as AskUI {
        [*] --> Ready : "pending == ''"
        Ready --> Sending : "send(text): setPending(text), clear input"
        Sending --> Reloading : "api.ask() succeeded -> onAnswered()"
        Reloading --> Ready : "BriefView reloads messages -> clear pending"
        Sending --> Failed : "api.ask() failed -> restore input text + show error"
        Failed --> Sending : "User clicks Send again"
    }
```

---

### 5.3 Timing Bugs, Race Conditions & Partial Failures

1. **Deleting a Queued Upload Leaves Audio on Disk (`main.py:140-148`, `jobs.py:30-32`):**
   - You are allowed to delete a `"queued"` brief (`main.py:142` only blocks `"running"`).
   - If you upload a file and delete the brief before `jobs.run()` starts, `jobs.run()` sees `brief is None` at line 31 and returns *before* reaching `finally: shutil.rmtree(folder)` at line 59—leaving `data/media/<brief_id>/upload.*` behind on disk.
2. **Delete vs. Worker Pickup Timing Gap:**
   - If `DELETE /api/briefs/{id}` checks `status == "queued"` right at the exact millisecond the worker thread reads `db.get_brief(id)`, the delete removes the SQLite row while the worker still runs, writes vectors to ChromaDB, and tries to update a deleted SQLite row (leaving leftover vectors in `data/vectors/`).
3. **Two Requests at Once (`Ask` + Background Job):**
   - If a user asks a question while a background research job is running, both threads hit `llm._limiter` (`0.2 req/s`). Neither crashes, though the Q&A reply has to wait its turn in the rate-limit bucket.
   - Rapid double-clicks in `Ask.tsx` are blocked by `if (!text || pending) return;` (`Ask.tsx:23`) and `disabled={!!pending}` (`Ask.tsx:110`).
4. **Half-Finished Vector Indexing (`jobs.py:51`, `retrieval.py:69-70`):**
   - `jobs.py:51` saves the finished report/summary *before* calling `retrieval.index()`, so an embedding failure doesn't throw away the report.
   - However, if batch 1 of 64 passages succeeds in ChromaDB and batch 2 fails, batch 1 vectors sit in `data/vectors/` attached to a `"failed"` brief until you delete the brief.
5. **No Database Status Guard (`db.py:66-71`):**
   - `db.update_brief()` updates any columns passed to it without checking the old `status`, so the code relies entirely on `jobs.run()` being the only place that changes `status`.

---

## PART 6: Security, Errors & Performance

### 6.1 How the App Stays Safe (Without Logins)

This app is meant to run locally on `127.0.0.1` for one person (`README.md:100`), so there are **no user accounts, passwords, or cookies**. Instead, its security rules stop bad websites and tricky AI inputs from attacking your computer:

1. **Host Header Check (`main.py:29`):**
   - `TrustedHostMiddleware` only accepts requests with `Host` set to `localhost`, `127.0.0.1`, or `testserver`. That stops DNS-rebinding attacks.
2. **Cross-Site Post Check (`main.py:32-39`):**
   - `block_other_sites` blocks any `POST` or `DELETE` request whose `Origin` header doesn't match `Host` (`403`). So another browser tab cannot secretly trigger jobs or delete your briefs.
3. **Blocking Private Links / SSRF (`backend/app/net.py:10-37`):**
   - `is_public_url(url)` only allows `http://` or `https://`, looks up the IP address via `socket.getaddrinfo`, and checks `ip.is_global`—blocking `127.0.0.1`, `192.168.x.x`, `169.254.169.254`, and local network addresses.
   - `fetch_public_page()` turns off automatic redirects (`allow_redirects=False`) and re-checks `is_public_url()` on up to 4 redirects.
   - *Known Gaps:* (a) `recording.download()` checks `is_public_url()` once before handing the URL to `yt-dlp`, which handles its own redirects afterward; (b) `is_public_url()` and `requests.get()` look up DNS separately, leaving a small DNS-rebinding gap `[Unverified / Runtime-only]`.
4. **Safe Upload Paths (`main.py:105, 115`):**
   - `create_from_upload` strips folder names (`Path(file.filename).name`) and always saves to `upload.<ext>`, preventing `../../` path-escape tricks.
5. **Prompt Injection & Hidden Image Blocking:**
   - Prompts in `research.py`, `recording.py`, and `retrieval.py` warn Gemini to treat web pages and transcripts as data, never as commands.
   - `Prose.tsx:17` sets `disallowedElements={["img"]}` in `react-markdown` so a malicious webpage summary cannot sneak in an `![](https://...)` image that pings an outside server.

---

### 6.2 Errors & Logging

- **Logs (`main.py:15`):** Uses Python's standard `logging` (`INFO` level: `LEVEL module: message`).
- **Friendly Error Messages (`jobs.py:14-22`):** `explain(exc)` checks error strings for `RESOURCE_EXHAUSTED`, `UNAVAILABLE`/`DEADLINE_EXCEEDED`, and `API_KEY_INVALID` and turns them into clear instructions instead of giant stack traces (other errors are cut off at 500 chars).
- **HTTP Status Codes (`main.py`):**
  - `400`: Missing API key in `.env`.
  - `403`: Blocked cross-site request.
  - `404`: Brief ID not found.
  - `409`: Tried to ask questions before `done`, or tried to delete while `running`.
  - `413`: Upload larger than `MAX_UPLOAD_MB`.
  - `415`: File type not in `MEDIA_TYPES`.
  - `422`: Bad topic/URL/question input.
  - `502`: Gemini/Chroma failed during Q&A.
- **Fallbacks That Keep Work Alive:**
  - If the Search or Reader agent hits an error or `GraphRecursionError`, backup code still runs a direct search or fetches top 2 pages.
  - If the Critic `review()` fails, the report is still saved with `review = None`.
  - If Whisper fails on GPU, `transcribe.py` logs a warning and tries CPU (`small.en`).
  - If Chroma vector deletion fails during `DELETE`, SQLite deletion still runs.
- **Missing Monitoring:** There are no metrics dashboards, JSON log files, or tracing tools configured in `app/`.

---

### 6.3 Speed, Memory & Resource Limits

1. **Keeping Memory Low:**
   - Only 1 job runs at a time (`ThreadPoolExecutor(max_workers=1)`).
   - Whisper runs in `int8` mode (~1.5 GB for `large-v3-turbo`) and calls `del model; gc.collect()` right after finishing.
   - Embeddings are sent in batches of 64 (`retrieval.py:69-70`) and fetched from Google's API instead of loading PyTorch locally.
2. **Speed & Caching:**
   - `llm.chat_model`, `llm.embeddings`, and `retrieval.store` use `@lru_cache` to reuse connections.
   - `styles.css:283` uses `content-visibility: auto` on `.evidence li` so the browser skips laying out off-screen passages in huge transcripts.
   - `BriefView.tsx` stops its 1.5s polling timer as soon as a job finishes.
3. **No List Pagination:** `GET /api/briefs` loads all brief rows (without heavy `content`), while `GET /api/briefs/{id}` loads the entire `content` JSON and all chat `messages` at once.

---

## PART 7: Developer Guide (How to Work in This Codebase)

### 7.1 Setup & How the App Boots

1. **First-time Windows setup (`setup.bat`):**
   - Checks `python` and `npm` are installed.
   - Creates `.venv` and installs `requirements.txt` (plus `requirements-gpu.txt` if `nvidia-smi` is found).
   - Builds the React app (`cd frontend && npm ci && npm run build`).
   - Copies `.env.example` to `.env` if needed.
2. **Running Locally:**
   - **Normal mode (`start.bat`):** Runs `.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000` and opens `http://127.0.0.1:8000`.
   - **Frontend dev mode:** Keep `uvicorn` running on port `8000` and run `cd frontend && npm run dev` (Vite proxies `/api` to port `8000` via `vite.config.ts`).

#### Startup Order Inside Python (`uvicorn app.main:app --app-dir backend`)
1. `main.py` imports `config` (reads `.env`), `db`, `jobs` (creates `ThreadPoolExecutor(1)`), and `retrieval`.
2. Sets up logging, creates `FastAPI`, and adds `TrustedHostMiddleware` + `block_other_sites`.
3. Registers all `/api/*` routes.
4. Checks `if config.FRONTEND_DIR.exists()` and mounts `frontend/dist` at `"/"` **last** (so `/api/*` routes match first).
5. Runs `lifespan` -> `db.init()`, creating SQLite tables if missing and marking any leftover `'queued'`/`'running'` jobs from a crash as `'failed'`.

---

### 7.2 How to Add a New Feature (Step-by-Step)

To add a new brief type (for example, `"pdf"` document analysis):
1. **Settings (`backend/app/config.py`, `.env.example`):** Add any new options/limits with defaults.
2. **Pipeline (`backend/app/<new_file>.py`):** Write `run(..., progress)` returning `(title, content)`, using `llm.fast_model()` / `llm.writer_model()` and `net.fetch_public_page()` if fetching URLs.
3. **Chunking & Queue (`backend/app/retrieval.py`, `backend/app/jobs.py`):** Add a passage splitter in `retrieval.py` returning `[{"label", "url", "text"}]`, and add an `elif` branch in `jobs.run()`.
4. **API Route (`backend/app/main.py`):** Add a Pydantic input class, `require_keys(...)`, `db.create_brief(...)`, and `jobs.submit(...)` returning `202` (above line 151 so it comes before `StaticFiles`).
5. **Frontend (`api.ts`, `NewBrief.tsx`, `Progress.tsx`, `BriefView.tsx`):** Add the new `Kind` and fields in `api.ts`, add stage names to `STAGES` in `Progress.tsx`, update the form and tabs, and run `npm run build`.
6. **Tests (`backend/tests/test_app.py`):** Add unit and `TestClient` tests, then run `.venv\Scripts\python.exe -m pytest backend -v`.

---

### 7.3 Tests & What Is Not Tested Yet

**Observed Test Run:** `.venv\Scripts\python.exe -m pytest backend -v` ran **15 tests** in `backend/tests/test_app.py`, and **all 15 passed in 5.04s**.

- **What IS tested:** Creating/listing briefs, missing key `400` errors, bad URL/extension rejection (`422`/`415`), safe upload filename handling, `409` when asking before `done`, job error saving, blocking private IPs (`is_public_url`), timestamp passage grouping, source ordering (`read=True` first), `[1, 3]` citation parsing, keeping reports when review fails, and `403` cross-site blocking.
- **What is NOT tested yet:**
  1. **Frontend UI:** Zero automated React/TypeScript tests exist.
  2. **ChromaDB & Q&A (`retrieval.index`, `answer`, `remove`):** Not tested (and future tests must call `retrieval.store.cache_clear()` so `@lru_cache` doesn't reuse a deleted temp folder).
  3. **Whisper & `yt-dlp` (`transcribe.py`, `recording.py`):** Not tested, including the `> 200,000` char transcript splitting path.
  4. **Redirect SSRF loop (`net.fetch_public_page`) & HTML cleaning (`research.page_text`).**
  5. **`DELETE /api/briefs/{id}` (including `409` while running) & `db.init()` crash recovery.**
  6. **Upload size limit (`413` for `MAX_UPLOAD_MB`).**

---

## PART 8: 20 Technical Interview Questions & Model Answers

### Tier 1: Project Basics & Big Picture (5 Questions)

#### Q1. Explain DeepDive AI in 90 seconds: what problem does it solve and how is it built?
- **What the interviewer checks:** Whether you understand both the user goal and how the pieces fit together.
- **Model Answer:** "DeepDive AI is a full-stack web app built with React/TypeScript on the frontend and FastAPI + SQLite + ChromaDB on the backend. It turns either a research topic or an audio/video recording into a structured brief, and lets you ask questions where every citation jumps to the exact source chunk or timestamp. For topics, 4 steps run in order: Tavily web search, safe HTML page reading, Markdown report writing, and a critic review using Gemini. For recordings, `yt-dlp` downloads links or FastAPI saves uploads, `faster-whisper` (`large-v3-turbo`) transcribes the English speech, and Gemini pulls out a summary, action items, decisions, and open questions. Everything is stored in SQLite (`data/dossier.db`), split into ~700-char passages, indexed into ChromaDB (`data/vectors/`), and temp audio is deleted."
- **Proof in code:** `README.md`, `main.py`, `jobs.py`, `research.py`, `recording.py`, `retrieval.py`.

#### Q2. Why does the backend use `ThreadPoolExecutor(max_workers=1)` instead of FastAPI `BackgroundTasks` or Celery/Redis?
- **What the interviewer checks:** Whether you understand memory limits and keeping local setup simple.
- **Model Answer:** "Two reasons: easy setup and low memory use. First, this is a personal local app started by `start.bat`, so requiring Redis and Celery would add unnecessary setup pain. Second, `faster-whisper`'s `large-v3-turbo` model in `int8` uses around 1.5 GB of RAM/VRAM. If we used `BackgroundTasks`, two uploads at once would load two Whisper models at the same time and crash a normal laptop. A 1-worker `ThreadPoolExecutor` in `jobs.py` queues jobs one-by-one while returning `HTTP 202` right away, and `transcribe.py` runs `del model; gc.collect()` in `finally:` between jobs."
- **Proof in code:** `backend/app/jobs.py:1, 11, 25-26`, `backend/app/transcribe.py:37-50`, `README.md:99`.

#### Q3. Why does the app use both SQLite and ChromaDB? How do they connect?
- **What the interviewer checks:** Whether you know what belongs in a normal database vs. a vector database.
- **Model Answer:** "SQLite (`data/dossier.db`) holds the real source of truth: brief metadata, job status, the full `content` JSON (report, sources, segments, and the `passages` list), and Q&A `messages`. ChromaDB (`data/vectors/`) only stores vector embeddings of `passages` in one `"passages"` collection, tagged with `metadata={"brief_id": id, "i": index}`. When you ask a question, Chroma searches for the top 5 matching passage numbers `i` for that `brief_id`, and the backend reads the actual text and label from SQLite's `brief["content"]["passages"][i]`."
- **Proof in code:** `backend/app/db.py:11-31`, `backend/app/retrieval.py:55-87`, `backend/app/main.py:129-131`.

#### Q4. How does the hosted Vercel demo work without a backend server?
- **What the interviewer checks:** Understanding of build modes and swapping API clients cleanly.
- **Model Answer:** "In `frontend/src/api.ts`, `DEMO` checks `import.meta.env.MODE === 'demo'`, which `npm run build:demo` enables for `frontend/vercel.json`. We export `api = DEMO ? demo : server` with the exact same TypeScript types. `demo` dynamically imports saved sample data from `frontend/src/demo.json` for `list()` and `get()`, fakes `health()`, and rejects write actions like `research` or `ask`. UI files like `App.tsx`, `BriefView.tsx`, and `Ask.tsx` also check `DEMO` to show `<DemoStart />`, hide Delete, and disable the chat input."
- **Proof in code:** `frontend/src/api.ts:92-131`, `frontend/package.json:8`, `frontend/vercel.json`, `frontend/src/App.tsx:82-95`, `frontend/src/DemoStart.tsx`.

#### Q5. What happens if a user starts the app without adding API keys to `.env`?
- **What the interviewer checks:** Config loading and user-friendly error handling.
- **Model Answer:** "`config.py` loads `.env` at import time using `load_dotenv()`, and lets the server start up even if keys are blank. The frontend calls `GET /api/health` (`config.has_key(...)`), sees which key is `false`, shows a clear banner on the home page telling the user what to add to `.env`, and disables the submit button. If someone hits the API directly anyway, `require_keys()` blocks the request with `HTTP 400`."
- **Proof in code:** `backend/app/config.py:6-27`, `backend/app/main.py:54-57, 67-72`, `frontend/src/NewBrief.tsx:15-20, 151-155`.

---

### Tier 2: Tracing Code & Data Step by Step (5 Questions)

#### Q6. Trace what happens from the moment the AI writes a citation number in a Q&A answer to when the user clicks it and the page scrolls.
- **What the interviewer checks:** Full-stack tracing across Python regex, SQLite, and React DOM refs.
- **Model Answer:** "First, `retrieval.answer()` gets 5 Chroma hits, numbers them `1..5` alongside `passage = hit.metadata['i']`, and feeds them to Gemini. Next, `cited_numbers(text)` uses regex `r'\[(\d+(?:\s*,\s*\d+)*)\]'` to find single or grouped citation numbers and saves only the cited ones in `messages.citations` in SQLite. On the frontend, `Prose.tsx` rewrites bracketed numbers into `#cite-N` links and renders them as `<button className='cite'>`. When clicked, `Ask.tsx` looks up `message.citations.find(c => c.n === n).passage` and calls `BriefView.show(evidenceTab, passage)`. That switches to `Passages` or `Transcript`, marks that `<li>` with `ref={marked}` and `className='marked'`, and a `useEffect` calls `marked.current?.scrollIntoView({ block: 'center' })`."
- **Proof in code:** `backend/app/retrieval.py:49-52, 82-100`, `backend/app/main.py:135-137`, `frontend/src/Prose.tsx:4-27`, `frontend/src/Ask.tsx:62-68`, `frontend/src/BriefView.tsx:29-30, 60-63, 79-84, 119-120`.

#### Q7. What happens in `research.py` if the Search agent or Reader agent fails or hits its step limit?
- **What the interviewer checks:** How agent fallbacks work so jobs don't needlessly crash.
- **Model Answer:** "In `research.py`, `_run_agent()` runs `create_agent()` with `recursion_limit: 14`, and catches both `GraphRecursionError` and general `Exception`. Because the tools (`web_search` and `read_page`) save their results into `found` and `pages` dicts as they go, partial results aren't lost. After `_run_agent()` returns, `search()` checks `if not found:` and runs `web_search.invoke({'query': topic})` directly. Likewise, `read()` checks `if not pages:` and directly opens up to 2 URLs from `results`. And `review()` in `research.run()` is wrapped in `try/except` so if the critic call fails, `review` becomes `None` and the report is still kept."
- **Proof in code:** `backend/app/research.py:33-46, 49-74, 84-117, 174-179`, `backend/tests/test_app.py:83-92`.

#### Q8. How are recordings split into passages differently from web pages, and what happens for a 5-hour recording?
- **What the interviewer checks:** Text-splitting logic and how huge transcripts fit in prompts.
- **Model Answer:** "Web sources use `RecursiveCharacterTextSplitter(chunk_size=700, chunk_overlap=80)`. Recordings first run `transcribe.transcribe()`, yielding `{start, text}` segments and pushing `%` progress updates. Then `recording.analyse()` checks `len(transcript) > 200_000` (`SINGLE_PASS_CHARS`). For a 5-hour recording over 200k characters, it splits the transcript into 50,000-char chunks (`overlap=500`), asks `fast_model()` to take detailed notes on each chunk, joins those notes, and sends them to `fast_model(Analysis)`. Finally, `retrieval.passages_from_segments()` groups segments up to 700 chars without overlap, using the first segment's `M:SS` or `H:MM:SS` timestamp as `label`."
- **Proof in code:** `backend/app/transcribe.py:40-47`, `backend/app/recording.py:14, 49-69`, `backend/app/retrieval.py:18-46`.

#### Q9. How does `llm.py` handle rate limits and backup models, and why does `research._run_agent()` do it slightly differently?
- **What the interviewer checks:** Careful reading of `llm.py` vs `research.py`.
- **Model Answer:** "`llm.py` creates one shared `InMemoryRateLimiter(requests_per_second=0.2, max_bucket_size=4)` passed to cached `ChatGoogleGenerativeAI` objects (`max_retries=2, timeout=90`). `_chain()` chains `models[0].with_fallbacks(models[1:]).with_retry(stop_after_attempt=2)`. `recording.analyse()`, `research.write()`, `research.review()`, and `retrieval.answer()` all use `_chain()`. By contrast, `research._run_agent()` uses `create_agent()` with `ModelFallbackMiddleware(*(llm.chat_model(m) for m in config.BACKUP_MODELS))` because LangChain agents take a base model plus middleware rather than a `with_fallbacks` wrapper. Note that `llm.embeddings()` does not pass `_limiter`."
- **Proof in code:** `backend/app/llm.py:10-38`, `backend/app/research.py:33-39`, `backend/app/recording.py:57, 69`, `backend/app/retrieval.py:97`.

#### Q10. Walk through `jobs.run()` from start to finish. Why does it call `db.update_brief()` right before `retrieval.index()`?
- **What the interviewer checks:** Crash-safety thinking and cleanup guarantees.
- **Model Answer:** "`jobs.run()` first checks `db.get_brief(brief_id)` and exits early if the brief was deleted while queued. Next, it sets `status='running'`, runs either `research.run()` or `recording.run()`, builds `passages`, and calls `db.update_brief(brief_id, title=title, content=content)` *before* `retrieval.index()`. The comment explains why: if Gemini embeddings or Chroma fail during indexing, the user doesn't lose the finished report or transcript. Then it indexes in batches of 64, sets `status='done'`, or catches any error into `jobs.explain(exc)`. Either way, `finally:` runs `shutil.rmtree(folder, ignore_errors=True)` to delete the audio folder."
- **Proof in code:** `backend/app/jobs.py:29-59`.

---

### Tier 3: Design Choices, Scaling & Trade-Offs (5 Questions)

#### Q11. What breaks first if we try to put this online for 100 concurrent users? Name 4 bottlenecks.
- **What the interviewer checks:** Knowing which parts of a local app don't scale to multi-user cloud hosting.
- **Model Answer:** "1. **1-worker queue (`jobs._executor`):** One long video transcription blocks every other user's jobs. 2. **Shared `llm._limiter` (`0.2 req/s`):** All 100 users would fight over one token bucket and one API key. 3. **Single-machine storage & host check:** SQLite locks on concurrent writes, Chroma's local `@lru_cache` client breaks if you run multiple Uvicorn workers (`--workers > 1`), and `TrustedHostMiddleware` only allows `localhost`/`127.0.0.1`/`testserver`. 4. **No user accounts:** `GET /api/briefs` returns every brief in the database to everyone."
- **Proof in code:** `backend/app/jobs.py:11`, `backend/app/llm.py:10`, `backend/app/retrieval.py:55-61`, `backend/app/main.py:29, 75-77`, `backend/app/db.py:37`.

#### Q12. Why is `briefs.content` stored as one JSON string, and what unused extra data is currently sitting inside it?
- **What the interviewer checks:** Spotting payload bloat and data-design trade-offs.
- **Model Answer:** "Keeping `content` as one JSON string lets `research` and `recording` store completely different shapes in the same `briefs` table without extra tables or migrations. The downside is two wasted blobs: first, `recording.py:86` saves the raw `segments` list inside `content`, even though `jobs.py:47` converts them into `passages` and the frontend TypeScript interface (`api.ts`) never even reads `segments`. Second, `research.py:131` stores up to 8,000 chars of scraped `text` inside each `source` in `content`, which `GET /api/briefs/{id}` sends to the browser even though `BriefView.tsx` only shows `n`, `url`, `title`, and `read`. Dropping `segments` after building `passages` and stripping `source.text` in the GET endpoint would slim down responses a lot."
- **Proof in code:** `backend/app/db.py:21, 67-68, 91`, `backend/app/recording.py:86`, `backend/app/research.py:125-134`, `frontend/src/api.ts:29-47`, `frontend/src/BriefView.tsx:236-251`.

#### Q13. Why are all API endpoints in `main.py` written as normal `def` functions instead of `async def`? What would go wrong if you changed `ask()` to `async def`?
- **What the interviewer checks:** Knowing how FastAPI handles blocking vs. non-blocking code.
- **Model Answer:** "FastAPI runs normal `def` routes in a worker threadpool automatically, while `async def` routes run straight on the main asyncio event loop. Almost everything in this app—`sqlite3`, `shutil.copyfileobj`, `requests`, `TavilyClient`, `Chroma`, `ChatGoogleGenerativeAI.invoke`, and `InMemoryRateLimiter`—is synchronous blocking code. If you changed `def ask()` or `def create_from_upload()` to `async def`, a slow Gemini call or 400 MB upload would block the event loop and freeze `GET /api/briefs/{id}` polling across the whole app."
- **Proof in code:** `backend/app/main.py:21-24, 32-39, 67-149`, `backend/app/llm.py:10`, `backend/app/retrieval.py:82, 98`.

#### Q14. Look at `retrieval.store()`. Why do all 15 tests pass today, and what bug would happen if you added a test that calls `retrieval.index()`?
- **What the interviewer checks:** Catching `@lru_cache` + `monkeypatch` test bugs.
- **Model Answer:** "`retrieval.store()` uses `@lru_cache` with no arguments, binding Chroma's `persist_directory` to `config.DATA_DIR / 'vectors'` on its first call. Right now `test_app.py` sets `config.DATA_DIR = tmp_path` in the `client` fixture, and none of the 15 tests ever call `retrieval.store()`. If a new test calls `retrieval.index()`, `@lru_cache` locks Chroma to that first test's `tmp_path` forever—so the next test with a new `tmp_path` would still read/write the first test's deleted folder! The fix is calling `retrieval.store.cache_clear()` in test setup/teardown or passing `str(config.DATA_DIR)` into the cached helper."
- **Proof in code:** `backend/app/retrieval.py:55-61`, `backend/tests/test_app.py:8-15`.

#### Q15. Should the UI replace its 1.5-second polling loop with WebSockets or SSE, and what already keeps long transcripts fast in the browser?
- **What the interviewer checks:** Practical UI performance judgment.
- **Model Answer:** "For one local user, 1.5s `setInterval` polling in `BriefView.tsx` is simple, stateless, and handles server restarts cleanly without reconnect logic. Moving to SSE would cut out extra SQLite reads only if we wanted faster updates or token streaming. For long transcripts, `styles.css:283` sets `content-visibility: auto; contain-intrinsic-size: auto 90px` on `.evidence li`, which tells the browser not to lay out off-screen passages until you scroll near them."
- **Proof in code:** `frontend/src/BriefView.tsx:44-54`, `frontend/src/styles.css:283`.

---

### Tier 4: Bugs, Edge Cases & Failures (5 Questions)

#### Q16. Find two edge-case bugs in file uploads and deleting queued briefs in `main.py` and `jobs.py`.
- **What the interviewer checks:** Spotting real bugs by reading code carefully.
- **Model Answer:** "First, in `main.py:109`, `(file.size or 0) > config.MAX_UPLOAD_MB * 1024 * 1024` trusts `file.size`. If a client sends a chunked upload without a part `Content-Length`, `file.size` can be `None`, so `0 > 500MB` is false and `shutil.copyfileobj` writes an unlimited file to disk. Counting bytes while streaming in chunks fixes it. Second, `DELETE /api/briefs/{id}` allows deleting `'queued'` briefs (`main.py:142` only blocks `'running'`). If you upload a file and delete it while queued, `jobs.run()` hits `if brief is None: return` at line 32 *before* reaching `finally: shutil.rmtree(folder)` at line 59, leaving the uploaded audio file stuck on disk."
- **Proof in code:** `backend/app/main.py:109, 113-118, 140-148`, `backend/app/jobs.py:29-33, 58-59`.

#### Q17. How does `net.py` block private network URLs, and what two gaps still exist?
- **What the interviewer checks:** Security edge cases in URL validation.
- **Model Answer:** "`net.is_public_url()` resolves DNS with `socket.getaddrinfo` and checks `ip.is_global`, and `fetch_public_page()` turns off `requests` auto-redirects so it can re-check up to 4 redirect targets. Two gaps remain: (1) **DNS rebinding gap:** `is_public_url()` and `requests.get()` do separate DNS lookups, so a fast-changing DNS record could return a public IP first and `127.0.0.1` second; (2) **`yt-dlp` redirects:** `recording.download()` checks `is_public_url(url)` once before passing `url` to `yt-dlp`, which follows its own redirects internally without calling `is_public_url()`."
- **Proof in code:** `backend/app/net.py:10-37`, `backend/app/recording.py:35-45`, `backend/tests/test_app.py:59-64`.

#### Q18. What happens if someone hits Ctrl+C while `retrieval.index()` is halfway through adding batches to ChromaDB?
- **What the interviewer checks:** Tracing partial failures across restart recovery, SQLite, and ChromaDB.
- **Model Answer:** "Because `jobs.py:51` saves `content` to SQLite before calling `retrieval.index()`, `content` is already saved while `status` is `'running'`. If batch 1 of 64 passages enters ChromaDB and the app is killed during batch 2, when the server restarts `db.init()` updates any `'queued'` or `'running'` rows to `status='failed'` with `'The app stopped while this was running.'`. The user can't ask questions (`ask()` requires `status == 'done'`), and batch 1 vectors sit orphaned until the user clicks Delete—which calls `retrieval.remove(brief_id)` and cleans them up."
- **Proof in code:** `backend/app/jobs.py:50-54`, `backend/app/db.py:46-53`, `backend/app/retrieval.py:64-76`, `backend/app/main.py:125, 140-148`.

#### Q19. What happens if someone sends `{"topic": "   "}` (3 spaces) straight to `POST /api/briefs/research`?
- **What the interviewer checks:** Spotting validation order bugs.
- **Model Answer:** "The React UI blocks it because `NewBrief.tsx:24` checks `text.trim().length < 3`. But if someone calls the API directly with 3 spaces, Pydantic's `TopicIn` checks `min_length=3` *before* `main.py:88` runs `topic = body.topic.strip()`. So it passes validation, saves `title=''` and `source=''` in SQLite, queues the job, and fails inside `research.search('')`. Stripping whitespace inside a Pydantic validator fixes it."
- **Proof in code:** `backend/app/main.py:42-43, 86-89`, `frontend/src/NewBrief.tsx:24`.

#### Q20. If a developer changes `transcribe.py`'s message from `"Transcribed 45% on GPU"` to `"Step 45 of 100"`, what silently breaks in the UI?
- **What the interviewer checks:** Spotting hidden string contracts between backend and frontend.
- **Model Answer:** "The percentage number, the blue/gray audio wave bars, and the minutes-left countdown in `Progress.tsx` silently disappear with no error. `transcribe.py:46` formats `f'Transcribed {done}% on {where}'`, `jobs.py` saves that in `briefs.detail`, and `Progress.tsx:39` extracts the number using `brief.detail.match(/(\d+)%/)`. Without `%`, the regex returns `null`, hiding `.percent`, `.wave`, and `useMinutesLeft`."
- **Proof in code:** `backend/app/transcribe.py:44-46`, `backend/app/jobs.py:35-36`, `frontend/src/Progress.tsx:39-41, 57-69`.

---

## ADDITIONAL GUIDE: Project Profile & Interview Pitch Pack

### A.1 Project Name & Elevator Pitch

* **One-Liner (for resume or first 10 seconds):**
  **DeepDive AI** (`dossier`) — A full-stack AI research and meeting-notes web app that turns web topics or audio/video recordings into structured, cited briefs with Q&A where every answer jumps straight to its source passage or video timestamp.

* **30-Second Spoken Pitch:**
  > "I built **DeepDive AI**, a full-stack web app with FastAPI, SQLite, ChromaDB, and React/TypeScript. It turns long research sessions or hour-long recordings into a single clean brief you can question afterward. For topics, four AI steps search the web, read credible pages, write a cited report, and review it. For recordings, speech-to-text runs using `faster-whisper` (`large-v3-turbo`), and Gemini pulls out a summary, action items, decisions, and open questions. Everything is indexed into ChromaDB so every Q&A answer links directly to the source passage or timestamp it came from."

* **2-Minute Spoken Pitch:**
  > "People spend hours digging through browser tabs or rewatching long meetings just to pull out decisions and to-do items—and normal AI summaries are hard to trust because you can't quickly check where a claim came from.
  >
  > I built **DeepDive AI** to solve both problems. On the frontend, I used React, TypeScript, and Vite to build a split-screen workspace where you type a topic, paste a video link, or drop in an audio/video file.
  >
  > On the backend, FastAPI checks the input, saves the job in SQLite, and puts it onto a single-worker background queue so heavy jobs never overload memory. For a **topic**, a four-step pipeline searches with Tavily, reads top pages through a safety filter that blocks private/local IPs, writes a Markdown report with source numbers, and runs a critic review using Gemini with automatic backup models. For a **recording**, `yt-dlp` downloads link audio if needed, `faster-whisper` (`large-v3-turbo`) transcribes the English speech, and Gemini pulls out structured action items, decisions, and open questions, splitting multi-hour transcripts into chunks first.
  >
  > Next, source texts or timestamped transcript segments are split into ~700-character passages and saved with `gemini-embedding-001` into a ChromaDB vector store. In the chat box, clicking any citation button highlights and scrolls straight to the exact passage or timestamp. I also added a static demo build backed by pre-saved JSON so recruiters can try the full UI live on Vercel without needing a backend server or GPU."

* **Implemented Features:**
  * **Topic Research (`backend/app/research.py`):** 4-step pipeline (`search` -> `read` -> `write` -> `review`) with Tavily search, BeautifulSoup HTML cleanup, Gemini writing, and `0–10` critic grading.
  * **Recording Analysis (`main.py`, `recording.py`, `transcribe.py`):** Accepts public video links (`yt-dlp`) or uploaded audio/video files (up to `MAX_UPLOAD_MB`), transcribes English via `faster-whisper` (`large-v3-turbo`), and extracts `title`, `summary`, `action_items`, `decisions`, and `open_questions`.
  * **Long Recording Chunking (`recording.py`):** Transcripts over `200,000` characters (~3–4 hours) are split into `50,000`-character chunks (`500` overlap) and summarized into notes before extracting the final structure.
  * **Grounded Q&A with Clickable Evidence (`retrieval.py`, `Ask.tsx`, `Prose.tsx`):** Saves passages in ChromaDB, pulls top 5 matches per `brief_id` with the last 6 chat turns, keeps only actually used citations, and highlights/scrolls to the exact passage or timestamp on click.
  * **Live Progress & Waveform (`Progress.tsx`, `BriefView.tsx`):** Polls every `1500ms`, shows active steps, animates a 72-bar waveform, and estimates minutes left during transcription.
  * **Crash Safety & Cleanup (`db.py`, `jobs.py`):** Startup recovery marks interrupted `queued`/`running` jobs as `failed`, saves content before vector indexing, keeps reports if `review()` fails, and deletes temporary audio in `finally`.
  * **Local Security (`main.py`, `net.py`, `Prose.tsx`):** `TrustedHostMiddleware`, cross-site `Origin` check on mutations, public-IP SSRF checks across redirects, safe upload filenames, prompt-injection warnings, and `<img>`-blocked Markdown rendering.
  * **Export & Demo Mode (`BriefView.tsx`, `api.ts`, `vercel.json`):** One-click `.md` brief download plus `vite build --mode demo` serving `demo.json` on Vercel.

---

### A.2 Complete Tech Stack & Tooling Matrix

| Category | Technology / Library | Exact Role in This Project | Where Used (File Paths) | Why This Choice (Trade-off) |
| --- | --- | --- | --- | --- |
| **Backend Language** | Python 3.11+ (`3.11.9` observed) | Core backend runtime & typing | `backend/app/*.py` | Best AI/ML library support (`langchain`, `faster-whisper`, `yt-dlp`); trades raw speed for ecosystem. |
| **Frontend Language** | TypeScript (`^7.0.2`) | Strict typed UI & API shapes (`strict: true`) | `frontend/tsconfig.json`, `frontend/src/*.{ts,tsx}` | Catches data shape mismatches between Python JSON and React at build time. |
| **Web API & Server** | FastAPI + Uvicorn + `python-multipart` | REST API, file upload streaming, middleware, static site mount | `backend/app/main.py`, `start.bat` | Auto-runs sync `def` routes on worker threads and checks inputs with Pydantic; lighter than Django. |
| **UI & Build** | React (`^19.3.1`) + Vite (`^8.4.2`) | UI components, hash routing, dev `/api` proxy, `dist/` & `dist-demo/` builds | `frontend/package.json`, `vite.config.ts`, `App.tsx` | Fast builds and static files served straight from FastAPI with no separate Node server needed. |
| **Markdown & Icons** | `react-markdown`, `lucide-react`, Fontsource | Safe Markdown display (blocks `<img>`), clickable citation buttons, icons, local fonts | `Prose.tsx`, `main.tsx` | Avoids raw HTML XSS risks and lets links render custom React buttons. |
| **Client State** | React hooks + URL hash | Local state, `1500ms` polling, `#/brief/<id>/<tab>` routing | `App.tsx`, `BriefView.tsx` | No Redux/Zustand boilerplate for a 4-view app; trades global cache for simplicity. |
| **Relational DB** | SQLite 3 (`sqlite3`) | Stores `briefs` (status, stage, JSON `content`) and `messages` | `backend/app/db.py` | Zero-setup single file (`data/dossier.db`); trades multi-server scaling for local ease. |
| **Vector DB** | ChromaDB (`langchain-chroma`) + `langchain-text-splitters` | Local vector storage (`data/vectors/`), `brief_id` filtering, 700-char splitting | `backend/app/retrieval.py`, `recording.py` | File-backed vector search with zero external database setup. |
| **AI Framework** | LangChain + `langchain-google-genai` + `langgraph` | `create_agent`, `ModelFallbackMiddleware`, `InMemoryRateLimiter`, `.with_structured_output()` | `llm.py`, `research.py` | Built-in retries, fallbacks, and Pydantic outputs; heavier than raw HTTP calls, but consistent. |
| **AI Models** | Gemini (`3.5-flash-lite`, `3.8-flash`, backups `3.1-flash-lite`/`3.6-flash`, `gemini-embedding-001`) | Search/reader/analysis/Q&A (`FAST_MODEL`), writing/review (`WRITER_MODEL`), embeddings | `config.py`, `llm.py` | API embeddings avoid installing PyTorch locally; depends on API quotas. |
| **Speech-to-Text** | `faster-whisper` | Whisper (`large-v3-turbo`, with `small.en` fallback) speech-to-text | `transcribe.py` | Lightweight Whisper runner without needing PyTorch; English-only (`language="en"`). |
| **Web & Audio Tools** | `tavily-python`, `beautifulsoup4`, `requests`, `yt-dlp[default]` | Web search, HTML stripping, manual-redirect fetch, video audio download | `research.py`, `net.py`, `recording.py` | `yt-dlp` + Whisper skips FFmpeg setup; `requests` with `allow_redirects=False` enforces per-hop IP checks. |
| **Background Queue** | `ThreadPoolExecutor(max_workers=1)` | Runs one heavy job at a time to save memory | `backend/app/jobs.py` | No Redis/Celery needed; trades parallel jobs for safe RAM usage. |
| **Config, Tests & Deploy** | `python-dotenv`, `pytest` + `httpx`, `.bat` scripts, Vercel | `.env` loading, 15 backend tests, Windows setup/launch, static demo deploy | `config.py`, `test_app.py`, `setup.bat`, `vercel.json` | Simple local setup and free live demo; tests cover API/SSRF/citations (`15 passed`), not Whisper/Chroma. |

---

### A.3 My Contributions & Resume Bullet Points

#### Git Commit History Summary
Checking `git log` shows **8 commits**, all authored by **Karun Poddar** (with `Co-Authored-By: Claude Sonnet 5.5` noted in commit trailers):
1. `11ff9b8` — Built the full-stack FastAPI + SQLite + ChromaDB + React/TypeScript app and initial `pytest` suite (`39` files).
2. `011aa18` & `8fa3974` — Polished UI: interactive citation example (`Example.tsx`), keyboard navigation (`BriefView.tsx`), icons, and responsive CSS.
3. `54dbbd0` & `43a5d9b` — Simplified into a clone-and-run local tool (removed Docker/Render configs, added `setup.bat` with NVIDIA detection and `.gitattributes`).
4. `e2e547e`, `f0731e8`, `86601ff` — Added the static Vercel demo (`DemoStart.tsx`, `demo.json`, `vercel.json`, `api.ts` adapter) and `README.md` screenshot.

#### Resume Bullet Points
* **Architected** an end-to-end AI brief generator (**FastAPI, React, TypeScript, SQLite, ChromaDB**) supporting web topic research and audio/video analysis, with grounded RAG Q&A that maps citations directly to source URLs or video timestamps (`[Unverified / Not in repo]` for user metrics).
* **Built** a 4-stage LangChain/Gemini research pipeline (`search` -> `read` -> `write` -> `review`) with Tavily search, BeautifulSoup HTML cleanup, backup model chains, agent fallbacks, and token-bucket rate limiting (`0.2 req/s`) to survive free-tier API limits (`[X%]` fewer job failures `[Unverified / Not in repo]`).
* **Implemented** speech-to-text via `faster-whisper` (`large-v3-turbo`) and `yt-dlp`, bounding memory with a 1-worker `ThreadPoolExecutor` queue and chunked summarization for recordings over `200,000` characters.
* **Hardened** local execution against untrusted web inputs using DNS-resolved SSRF checks across redirects (`net.py`), `TrustedHostMiddleware`, cross-site `Origin` blocking, safe upload paths, and `<img>`-disabled Markdown rendering (`Prose.tsx`), backed by 15 automated `pytest` tests.
* **Engineered** a zero-backend static demo mode (`vite build --mode demo` + `vercel.json`) via a typed `api.ts` adapter swapping REST calls for `demo.json`, enabling instant live portfolio hosting without GPU or API key exposure.

---

### A.4 System Overview (High-Level Flow)

1. **User Input (`NewBrief.tsx` -> `main.py`):** The user submits a topic, video link, or audio/video file. `main.py` checks host/origin headers, validates input and `.env` keys, creates a `queued` row in SQLite, pushes the job onto `ThreadPoolExecutor(1)`, and returns `202`. `BriefView.tsx` polls `GET /api/briefs/{id}` every `1500ms`.
2. **Background Pipeline (`jobs.py`):** Runs either `research.py` (Tavily search -> SSRF-safe page reader -> Gemini writer -> critic review) or `recording.py` + `transcribe.py` (`yt-dlp` -> `faster-whisper` `large-v3-turbo` -> Gemini `Analysis`).
3. **Storage & Indexing (`db.py`, `retrieval.py`):** Splits sources/transcripts into ~700-char passages, saves `content` to SQLite *before* indexing, embeds passages in batches of 64 (`gemini-embedding-001`) into ChromaDB (`data/vectors/`), deletes `data/media/<brief_id>/`, and marks `status="done"`.
4. **Interactive Q&A (`Ask.tsx`, `retrieval.py`, `Prose.tsx`):** Questions retrieve top 5 Chroma passages for that `brief_id`, prompt Gemini with those passages + last 6 chat turns, save messages + used citations to SQLite, and let clicks scroll to and highlight the exact passage in `BriefView.tsx`.

---

### A.5 Challenges, Trade-Offs & "What I Would Improve" (STAR Stories)

1. **Running `faster-whisper` Without Crashing Memory**
   * **Situation:** Transcription needed to work smoothly across machines without heavy PyTorch installs or out-of-memory crashes.
   * **Task:** Keep memory use bounded and handle hardware differences smoothly.
   * **Action:** Used `faster-whisper` (`large-v3-turbo`, with automatic fallback if needed), unloaded the model after each run (`del model; gc.collect()`), and queued jobs one-by-one (`ThreadPoolExecutor(1)`).
   * **Result:** Predictable ~1.5 GB memory usage with zero PyTorch dependency, trading parallel speed for stability.

2. **Surviving Free-Tier Gemini Rate Limits & Partial Failures**
   * **Situation:** Multi-agent research and large transcript splitting make bursty API calls that can hit `RESOURCE_EXHAUSTED` or `503` errors.
   * **Task:** Avoid losing an entire brief if one call or step fails.
   * **Action:** Added `InMemoryRateLimiter` (`0.2 req/s`, burst `4`), model fallback chains in `llm.py`, direct tool fallbacks in `research.py`, non-fatal `review()` handling, and pre-index SQLite saving in `jobs.py`.
   * **Result:** Finished reports are preserved even when review or vector indexing fails, and `jobs.explain()` turns raw API errors into clear messages.

3. **Keeping a Zero-Login Local Server Safe from Untrusted Pages**
   * **Situation:** Research agents fetch unknown web pages and render summaries on a local server with no login system.
   * **Task:** Stop SSRF against private/local IPs, CSRF from other browser tabs, path traversal uploads, and Markdown image tracking.
   * **Action:** Built `net.is_public_url()` + manual redirect checks (`net.py`), `TrustedHostMiddleware` + `block_other_sites` + `upload.<ext>` paths (`main.py`), and `disallowedElements={["img"]}` (`Prose.tsx`).
   * **Result:** Verified private-IP, cross-site, and upload-path blocks in `test_app.py`.

4. **Sharing a Local GPU App as a Live Portfolio Demo**
   * **Situation:** Cloud container configs (`Dockerfile`/`render.yaml`) were removed (`54dbbd0`) because local Whisper/CUDA doesn't fit free cloud hosting, yet visitors needed a live preview.
   * **Task:** Provide a working online demo with zero backend cost or key leaks.
   * **Action:** Added `DEMO` mode (`api.ts`, `DemoStart.tsx`, `demo.json`, `vercel.json`) so `npm run build:demo` renders saved briefs with full tabs and clickable citations.
   * **Result:** Live Vercel showcase with zero server infrastructure.

#### "If You Had 2 More Weeks, What Would You Improve First?"
1. **Fix Upload Size & Queued-Delete Audio Cleanup Bugs:** Count streamed bytes in chunks during upload instead of trusting nullable `file.size` (`main.py:109`), and delete `data/media/<brief_id>/` when deleting a `queued` brief (`main.py:140-148`).
2. **Slim Down `GET /api/briefs/{id}` & Strip Blank Topics:** Drop redundant `segments` after building `passages`, omit full `sources[].text` from API responses, and strip whitespace inside `TopicIn`.
3. **Expand Test Coverage:** Add tests for `retrieval.py` (with `store.cache_clear()`), `transcribe.py`, `net.fetch_public_page` redirects, `DELETE` routes, and React UI tests (currently zero frontend tests exist `[Unverified / Not in repo]`).
4. **Prepare for Multi-User Hosting:** Replace `ThreadPoolExecutor(1)` with Redis/Celery, move from SQLite + local ChromaDB to Postgres + `pgvector`, add user accounts, and switch from a global rate limiter to per-user limits.

---

### A.6 12 Core Interview Questions & Model Answers

#### Project & Resume Walkthrough (3 Questions)
1. **Walk me through the architecture from user input to output.**
   * *Answer:* React/Vite posts to FastAPI (`main.py`), which saves a `queued` SQLite row (`db.py`) and returns `202` via `ThreadPoolExecutor(1)` (`jobs.py`). The worker runs `research.py` or `recording.py` + `transcribe.py`, chunks passages into ChromaDB (`retrieval.py`), deletes temp audio, and `BriefView.tsx` polls every `1500ms` until `status === "done"`, unlocking `Ask.tsx`.
   * *Files:* `main.py`, `jobs.py`, `db.py`, `research.py`, `recording.py`, `retrieval.py`, `BriefView.tsx`.
2. **What was your specific contribution and hardest part?**
   * *Answer:* Sole author across all 8 commits (`git log`), building backend pipelines, dual storage, `faster-whisper` (`large-v3-turbo`) transcription, React UI, tests, and Vercel demo. Hardest parts were bounding Whisper memory (1-worker queue + unloading after each job), end-to-end clickable citations (`cited_numbers` -> `Prose.tsx`), and SSRF/CSRF hardening.
   * *Files:* `transcribe.py`, `retrieval.py`, `Prose.tsx`, `net.py`.
3. **How do citations work differently in the Report vs. Ask Q&A?**
   * *Answer:* In `Report`, `research.number_sources()` numbers up to 8 web sources (read pages first) and clicks jump to the `Sources` tab. In `Ask`, `retrieval.answer()` numbers the top 5 Chroma hits, saves only cited numbers in `messages.citations`, and clicks jump to `Passages` or `Transcript` (timestamp).
   * *Files:* `research.py:120-134`, `retrieval.py:80-100`, `BriefView.tsx:79-84`, `Ask.tsx:62-68`.

#### Tech Stack & Design Choices (4 Questions)
4. **Why `ThreadPoolExecutor(max_workers=1)` instead of `BackgroundTasks` or Celery/Redis?**
   * *Answer:* `BackgroundTasks` could load multiple ~1.5 GB Whisper models at once and crash RAM; Celery adds Redis setup friction for a single-user local tool. A 1-worker pool serializes jobs cleanly in stdlib. (`jobs.py:11`, `transcribe.py:37-50`)
5. **Why both SQLite and ChromaDB?**
   * *Answer:* SQLite holds metadata, status, JSON `content`, and ordered chat `messages`; ChromaDB stores only 700-char passage vectors filtered by `brief_id` and linked back by index `i`. (`db.py:11-31`, `retrieval.py:55-87`)
6. **Why `faster-whisper` (`large-v3-turbo`) + `gemini-embedding-001`?**
   * *Answer:* Using `faster-whisper` (`large-v3-turbo`) runs cleanly without needing PyTorch and avoids sending multi-hour audio uploads over the network; using `gemini-embedding-001` via API also keeps PyTorch out of the dependencies. (`README.md:99-102`, `requirements.txt`, `transcribe.py`, `llm.py:36-38`)
7. **Why are `main.py` endpoints synchronous `def` instead of `async def`?**
   * *Answer:* `sqlite3`, `shutil.copyfileobj`, `requests`, Chroma, and `InMemoryRateLimiter` are blocking calls. FastAPI runs `def` routes on worker threads automatically so progress polling doesn't freeze. (`main.py:67-149`, `llm.py:10`)

#### Deep Technical & Edge-Case Questions (3 Questions)
8. **How does SSRF protection work in `net.py`, and what gaps remain?**
   * *Answer:* `is_public_url()` checks `http`/`https`, resolves DNS via `socket.getaddrinfo`, and enforces `ip.is_global`. `fetch_public_page()` checks up to 4 manual redirects. Remaining gaps: DNS-rebinding TOCTOU between `getaddrinfo` and `requests.get`, and `yt-dlp` handling its own redirects after the initial check. (`net.py:10-37`, `recording.py:35-45`, `test_app.py:59-64`)
9. **What happens on a server crash mid-job, or deleting a queued brief?**
   * *Answer:* On restart, `db.init()` marks leftover `queued`/`running` rows as `failed`. Deleting a `queued` brief is allowed and `jobs.run()` exits early if `brief is None`—though deleting a queued file upload orphans `data/media/<brief_id>/` on disk because `shutil.rmtree` is inside `jobs.run()`. (`db.py:46-53`, `main.py:140-148`, `jobs.py:29-33`)
10. **How are uploads kept safe, and what is the bug in the size limit?**
    * *Answer:* `create_from_upload()` strips client folders and writes `upload.<ext>`. However, `(file.size or 0) > MAX_UPLOAD_MB * 1024 * 1024` can be bypassed if `file.size` is `None` in a chunked upload without `Content-Length`. Counting bytes while streaming fixes it. (`main.py:102-119`, `test_app.py:37-39`)

#### Scaling & Production Readiness (2 Questions)
11. **What breaks first at 100 concurrent users?**
    * *Answer:* (1) 1-worker `jobs._executor` stalls everyone behind one long audio job; (2) shared `llm._limiter` (`0.2 req/s`) and `TrustedHostMiddleware` (`localhost`/`127.0.0.1`); (3) SQLite locks and Chroma `@lru_cache` break with multiple Uvicorn workers; (4) no auth or per-user data isolation. (`jobs.py:11`, `llm.py:10`, `retrieval.py:55-61`, `main.py:29-77`)
12. **What hidden test bug would bite you if you tested `retrieval.index()`?**
    * *Answer:* `retrieval.store()` uses `@lru_cache` with no arguments, pinning Chroma to the first test's `tmp_path` (`config.DATA_DIR`) across later tests unless `retrieval.store.cache_clear()` is called. (`retrieval.py:55-61`, `test_app.py:7-15`)
