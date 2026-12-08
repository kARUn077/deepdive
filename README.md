# DeepDive AI

Turn a topic or a recording into a written brief, then question it. Every answer cites the passage it came from.

## What it does

**From a topic**, four agents hand off to each other:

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
| Agents | LangChain, Gemini (`gemini-3.8-flash`, `gemini-3.5-flash-lite` with fallback) |
| Retrieval | ChromaDB, `gemini-embedding-001` |
| Speech-to-text | faster-whisper (`large-v3-turbo`, int8) locally; Gemini when deployed |

```
React UI ──> FastAPI ──> job queue ──┬─> search > read > write > review ──┐
                │                    └─> download > transcribe > analyse ─┤
                │                                                         v
                └──────────── questions <──── ChromaDB <──── passages ────┘
```

## Setup (Windows)

You need Python 3.11+, Node.js 20+, a [Gemini API key](https://aistudio.google.com/apikey) and, for topic research, a [Tavily API key](https://app.tavily.com).

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-local.txt
.venv\Scripts\python -m pip install -r requirements-gpu.txt   # only with an NVIDIA GPU
cd frontend; npm install; npm run build; cd ..
copy .env.example .env                                        # then add your keys
.\start.bat
```

No FFmpeg install is needed. The first recording downloads the speech model (about 1.6 GB). Without a working GPU the app falls back to the smaller `small.en` model on the CPU.

## Deploy to Render

1. Push this folder to a GitHub repository.
2. In [Render](https://dashboard.render.com), choose **New**, then **Blueprint**, and select the repository.
3. Enter `GOOGLE_API_KEY`, `TAVILY_API_KEY` and an `APP_PASSWORD` of your choice.

The browser asks for the password (any user name). On the free plan the service sleeps when idle, saved briefs are lost on restart, there is no GPU (audio goes to Gemini), and YouTube may block the server, so upload a file instead.

## Development

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest backend
cd frontend; npm run dev      # with the API running on port 8000
```

## Design notes

- **Light on memory.** One job runs at a time, the speech model is released after each job, and embeddings come from an API, so PyTorch is not installed.
- **Single shared password.** There are no user accounts: everyone with the password sees the same briefs.
- **Untrusted input.** Agents cannot fetch private network addresses, and images in model output are not loaded.
- **What leaves your machine:** topics and searches go to Tavily and Google; transcript text and questions go to Google. On Gemini's free tier Google may use this data to improve its products, so do not use it for confidential recordings. Audio is deleted after transcription; the deployed version sends it to Google for transcription.
