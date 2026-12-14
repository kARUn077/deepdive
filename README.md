# DeepDive AI

Turn a topic or a recording into a written brief, then question it. Every answer cites the passage it came from.

**[Live demo](https://deepdive-orcin-mu.vercel.app)** with saved sample results. To create your own briefs, run the app on your computer.

![The DeepDive AI home screen](docs/home.png)

## What it does

**From a topic**, the research workflow runs four stages:

1. **Search** runs several web searches (Tavily).
2. **Reader** chooses the most credible results and reads them.
3. **Writer** drafts a report with numbered citations.
4. **Critic** scores the draft and lists what to improve.

**From a recording** (video link or audio/video file, English):

1. Speech is transcribed **on your own machine** with Whisper. The audio is not sent to an AI service.
2. The transcript becomes a summary, action items with owners and deadlines, decisions and open questions.

Both kinds of brief are indexed for retrieval-augmented Q&A. Clicking a citation highlights the source passage, with its timestamp for recordings.

## Stack

| Layer | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| API | FastAPI, background job queue, SQLite |
| AI workflows | LangGraph, Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite` with fallback) |
| Retrieval | ChromaDB, `gemini-embedding-001` |
| Speech-to-text | faster-whisper (`large-v3-turbo`, int8), local |

```
React UI ──> FastAPI ──> job queue ──┬─> search > read > write > review ──┐
                │                    └─> download > transcribe > analyse ─┤
                │                                                         v
                └──────────── questions <──── ChromaDB <──── passages ────┘
```

## Run it on your computer

You need:

- [Python](https://www.python.org/downloads/) 3.11 or newer
- [Node.js](https://nodejs.org) 22 or newer
- [Git](https://git-scm.com)
- A free [Gemini API key](https://aistudio.google.com/apikey)
- A free [Tavily API key](https://app.tavily.com) (only for topic research)

### Windows

```powershell
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
.\setup.bat
```

Open the new `.env` file, paste your keys after `GOOGLE_API_KEY=` and `TAVILY_API_KEY=`, save, then:

```powershell
.\start.bat
```

The app opens at http://127.0.0.1:8000.

### macOS or Linux

These steps have not been tested.

```bash
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
cp .env.example .env   # then add your keys
.venv/bin/python -m uvicorn app.main:app --app-dir backend --port 8000
```

### Good to know

- The first recording downloads the speech model (about 1.6 GB with an NVIDIA GPU, less on CPU).
- Without a working GPU the app uses the smaller `small.en` model on the CPU, which is slower.
- No FFmpeg install is needed.
- Gemini's free tier has daily limits and is sometimes busy; try again a little later.

## Development

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest backend
cd frontend; npm run dev      # with the API running on port 8000
```

## Deploying the frontend on Vercel

Use `frontend` as the Root Directory. The default build serves the sample briefs. To enable brief creation and Q&A, set `DOSSIER_BACKEND_URL` in Vercel to the HTTPS origin of a running FastAPI backend and redeploy. The build will select the live frontend and forward `/api` to that origin.

Configure the backend with persistent storage and server-side `GOOGLE_API_KEY` and `TAVILY_API_KEY` values. Set `DOSSIER_ALLOWED_HOSTS` to the API hostname and `DOSSIER_ALLOWED_ORIGINS` to the Vercel site's HTTPS origin. Protect access to the hosted app and its API so users can only access briefs intended for them.

## Design notes

- **Light on memory.** One job runs at a time, the speech model is released after each job, and embeddings come from an API, so PyTorch is not installed.
- **Built for local use.** It has no user accounts and listens only on `127.0.0.1`. Do not expose it to the internet as it is.
- **Untrusted input.** Agents cannot fetch private network addresses, and images in model output are not loaded.
- **What leaves your machine:** topics and searches go to Tavily and Google; transcript text and questions go to Google. On Gemini's free tier Google may use this data to improve its products, so do not use it for confidential recordings. Audio is deleted after transcription.
