# DeepDive AI

Turn a research topic or an English recording into a brief you can ask questions about. Follow the citations to check the web sources or timestamped transcript passages behind an answer.

**[Try the sample briefs](https://deepdive-orcin-mu.vercel.app)**

![DeepDive AI home screen](docs/home.png)

## Features

- **Topic research.** Tavily finds sources, a reader extracts page text, and Gemini writes a cited report. A LangGraph review step can send a low-scoring draft back for up to three rewrites.
- **Recording briefs.** Upload an audio or video file or paste a supported public video link. faster-whisper transcribes English speech on the backend machine. Gemini extracts a summary, action items, decisions, and open questions from the transcript.
- **Evidence-based Q&A.** ChromaDB retrieves relevant passages from the selected brief. Click a citation in an answer to jump to the supporting passage.
- **Brief library.** Follow background job progress, reopen saved briefs and conversations, and export briefs as Markdown.

## Architecture

```mermaid
flowchart LR
    Browser[React and TypeScript] -->|Start a brief or ask a question| API[FastAPI]
    API -->|Queues brief creation| Worker[Background worker]
    Worker -->|Topic| Research[LangGraph research]
    Worker -->|Recording| Recording[LangGraph transcription and analysis]
    Research -->|Report and sources| Worker
    Recording -->|Summary and transcript| Worker
    Worker -->|Saves brief and progress| SQLite[(SQLite)]
    Worker -->|Indexes passages| Chroma[(ChromaDB)]
    API -->|Retrieves evidence for Q&A| Chroma
    API -->|Loads briefs and saves conversations| SQLite
    API -->|Generates answers from retrieved text| Gemini[Gemini]
```

One background worker handles brief creation at a time. The API returns a brief ID immediately after accepting the job, and the browser polls for progress. SQLite stores the brief and chat history. ChromaDB stores passage embeddings for retrieval.

| Layer | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| API and storage | FastAPI, Uvicorn, SQLite |
| AI workflows | LangGraph, Gemini, Tavily, BeautifulSoup |
| Recording | faster-whisper, yt-dlp |
| Retrieval | ChromaDB, Gemini embeddings |

## Run locally

You need Git, Python 3.11 or newer, and Node.js 22.12 or newer. Set `GOOGLE_API_KEY` for Gemini and add `TAVILY_API_KEY` for topic research. [Gemini API keys](https://aistudio.google.com/apikey) · [Tavily dashboard](https://app.tavily.com)

### Windows

```powershell
git clone https://github.com/kARUn077/deepdive.git
cd deepdive
.\setup.bat
```

Add your keys to `.env`, then start the app.

```powershell
.\start.bat
```

Open [DeepDive AI on localhost](http://127.0.0.1:8000).

### macOS and Linux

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

The Windows setup is the verified local path. The first recording may download the speech model. The CPU path uses the smaller `small.en` model by default.

## Deploy on Vercel and Render

1. **Render backend.** Use the repository root. Build with `pip install -r requirements.txt` and start with the command below. Set `GOOGLE_API_KEY` and `TAVILY_API_KEY` in the Render environment.
2. **Vercel frontend.** Use `frontend` as the root directory. The Vercel build ships sample briefs by default. For live brief creation and Q&A, set `DOSSIER_BACKEND_URL` to the backend’s HTTPS origin and redeploy. Vercel forwards `/api` requests to Render.
3. **Host and origin.** On Render, set `DOSSIER_ALLOWED_HOSTS` to the backend hostname and `DOSSIER_ALLOWED_ORIGINS` to the frontend’s full HTTPS origin.

```bash
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port "$PORT" --workers 1
```

Check `/api/health` directly on Render and through Vercel. Then create a small brief to verify provider access and the full workflow.

The live app uses a shared library. Put authenticated access in front of the frontend and API before accepting private recordings. Set `DOSSIER_DATA_DIR` to a persistent disk mount to retain SQLite and ChromaDB data across Render restarts. [Render persistent disks](https://render.com/docs/disks) · [Vercel environment variables](https://vercel.com/docs/environment-variables)

The backend transcribes audio with Whisper and removes temporary media when the job exits. It sends text, including transcripts and questions, to Gemini for analysis and retrieval. Search queries go to Tavily. Keep provider keys in the backend environment or your local `.env`.

## Development

Run the backend tests from the repository root.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend
```

For frontend development, run `npm run dev` from `frontend` while the API is running on port `8000`. Use `npm run build:demo` from `frontend` to generate the sample-only site in `frontend/dist-demo`.
