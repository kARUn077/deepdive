# DeepDive AI (`dossier`) — LangGraph Architecture & Whole-Project Handbook

> **Accuracy & Scope Note:**
> - **Built Directly on LangGraph `StateGraph`:** Both `backend/app/research.py` and `backend/app/recording.py` now use explicit LangGraph `StateGraph` workflows (`StateGraph`, `MessagesState`, `ToolNode`, `tools_condition`, `START`, `END`), verified by `17 passed in 5.95s` in `pytest backend -v`.
> - **Archify Interactive Diagrams Included:** Generated using `tt-a1i/archify` (`deepdive-archify.html`), embedding four validated interactive diagrams (`architecture`, `workflow`, `lifecycle`, `erd`) alongside the Mermaid diagrams below.

---

## PART 1: Interview Pitch & How LangGraph Fits This Project

### 1.1 How to Explain This Project in an Interview

#### What Actually Runs on LangGraph (Real Code)
This project is built directly on **LangGraph `StateGraph`** (not `langchain.agents.create_agent`):
- **Sub-agent tool loops (`backend/app/research.py` `_run_agent`):** Uses `StateGraph(MessagesState)` with an `"agent"` node (`model.bind_tools(tools)` + `.with_fallbacks(...)`), a `"tools"` node (`ToolNode(tools)`), and `tools_condition` conditional routing, bounded by `recursion_limit: 14` and `GraphRecursionError`.
- **Topic Research pipeline (`backend/app/research.py` `run`):** Uses `StateGraph(ResearchState)` with four nodes (`search` -> `read` -> `write` -> `review`) and a conditional edge `route_after_review`: if `review["score"] < 7` and `retries < 3`, it loops back to `write` with the critic's `improvements` (maximum 3 retries).
- **Recording pipeline (`backend/app/recording.py` `run`):** Uses `StateGraph(RecordingState)` with a conditional entry edge (`fetch` for video URLs vs. `transcribe` directly for uploaded files) -> `analyse` -> `END`.

#### 30-Second Interview Summary (Ready to Speak)
> "I built **DeepDive AI**, a full-stack web app with FastAPI, SQLite, ChromaDB, and React/TypeScript that turns web topics or audio/video recordings into structured briefs you can question—where every citation jumps straight to the source page or timestamp.
>
> Both AI workflows run on **LangGraph `StateGraph`**. The research graph has `search`, `read`, `write`, and `review` nodes, where the Search and Reader nodes themselves run `StateGraph(MessagesState)` tool loops (`ToolNode` + `tools_condition` + `recursion_limit=14`), and a conditional edge redirects back to `write` up to 3 times if the Critic scores the report below `7`. The recording graph conditionally routes between `yt-dlp` download and uploaded audio, transcribes with `faster-whisper` (`large-v3-turbo`), and extracts structured action items, then indexes passages in ChromaDB for RAG Q&A."

---

### 1.2 Whole-Project Map (Every Folder & File)

| Layer | File Path | What It Does Today | Role in LangGraph View |
| --- | --- | --- | --- |
| **API & Security** | `backend/app/main.py` | FastAPI routes, `TrustedHostMiddleware`, `block_other_sites` CSRF check, upload validation, mounts `frontend/dist` | **Trigger / Entrypoint** that starts graph/pipeline runs and serves Q&A |
| **Job Queue** | `backend/app/jobs.py` | Runs 1 background job at a time (`ThreadPoolExecutor(max_workers=1)`), tracks `stage`/`detail`, cleans temp audio | **Graph Runner / Executor** driving progress callbacks and error recovery |
| **Research Pipeline** | `backend/app/research.py` | LangGraph `StateGraph(ResearchState)` (`search -> read -> write -> review` with `score < 7` max-3 retry edge) + `StateGraph(MessagesState)` tool loops (`ToolNode`, `tools_condition`) | **Primary LangGraph Graph** + Tool-Calling Subgraphs |
| **Recording Pipeline** | `backend/app/recording.py` | LangGraph `StateGraph(RecordingState)` routing `START -> fetch|transcribe -> analyse -> END` | **Conditional LangGraph Workflow** |
| **Speech-to-Text** | `backend/app/transcribe.py` | Runs `faster-whisper` (`large-v3-turbo` with fallback), streams `%` progress, frees memory in `finally` | **Transcribe Node / Tool** executed locally with strict memory cleanup |
| **RAG & Embeddings** | `backend/app/retrieval.py` | Splits sources/segments into ~700-char passages, stores vectors in ChromaDB, answers Q&A with filtered citations | **Index Node** (at end of pipeline) + standalone **Q&A Retrieval Chain** |
| **LLM Gateway** | `backend/app/llm.py` | Shared `InMemoryRateLimiter` (`0.2 req/s`, burst `4`), `@lru_cache` Gemini clients, fallback model chains | **Shared Model Provider** used by every LLM node and agent |
| **Database** | `backend/app/db.py` | SQLite schema (`briefs`, `messages`), startup crash recovery (`init`), JSON read/write helpers | **App State Store** (persists `status`, `stage`, `detail`, `content`, `messages`) |
| **URL Safety** | `backend/app/net.py` | DNS check (`is_public_url`) + manual redirect loop (`fetch_public_page`) blocking private/local IPs | **Tool Guard** protecting the Reader node and `yt-dlp` from SSRF |
| **Settings** | `backend/app/config.py` | Loads `.env` (`GOOGLE_API_KEY`, `TAVILY_API_KEY`, model names, `MAX_UPLOAD_MB`) | **Runtime Config** shared across all modules |
| **Frontend UI** | `frontend/src/*.{ts,tsx}` | React 19 SPA (`App`, `NewBrief`, `BriefView`, `Progress`, `Ask`, `Prose`, `Example`, `DemoStart`, `api.ts`) | Polls state (`1500ms`), shows live stage steps, renders clickable citations |
| **Tests** | `backend/tests/test_app.py` | 17 `pytest` tests (`17 passed in 5.95s`) covering API, SSRF, citations, failure paths, and max-3 rewrite loop | Verifies guards, fallback behavior, and conditional graph routing |

---

## PART 2: Architecture Overview (Actual Code vs. LangGraph View)

### 2.1 System Architecture Diagram (`flowchart LR`)

Solid lines (`-->`) show **real verified code calls (`EXTRACTED`)**. Dashed lines (`-.->`) show **runtime HTTP, database, or external API connections (`INFERRED`)**.

```mermaid
flowchart LR
  subgraph UI["Frontend (React 19 + Vite)"]
    NEW["NewBrief.tsx"] -->|"EXTRACTED"| API["api.ts"]
    VIEW["BriefView.tsx\n(1.5s poll)"] -->|"EXTRACTED"| API
    ASK["Ask.tsx + Prose.tsx"] -->|"EXTRACTED"| API
    PROG["Progress.tsx"] -->|"EXTRACTED"| VIEW
  end

  subgraph Server["FastAPI + Queue"]
    MAIN["main.py\n(Host + Origin Guards)"]
    API -.->|"INFERRED HTTP /api/*"| MAIN
    MAIN -->|"EXTRACTED"| DB["db.py"]
    MAIN -->|"EXTRACTED"| JOBS["jobs.py\nThreadPoolExecutor(1)"]
    MAIN -->|"EXTRACTED"| RET["retrieval.py"]
  end

  subgraph LangGraphLayer["Pipelines & LangGraph Agents"]
    JOBS -->|"EXTRACTED"| RES["research.py\n(StateGraph: 4 nodes + retry)"]
    JOBS -->|"EXTRACTED"| REC["recording.py\n(StateGraph: fetch|transcribe)"]
    JOBS -->|"EXTRACTED"| RET
    RES -->|"EXTRACTED StateGraph(MessagesState)\nToolNode + tools_condition"| AGENT["LangGraph Tool Loop\n(recursion_limit=14)"]
    RES -->|"EXTRACTED"| NET["net.py (SSRF Guard)"]
    REC -->|"EXTRACTED"| NET
    REC -->|"EXTRACTED"| TR["transcribe.py\n(faster-whisper)"]
  end

  subgraph External["Models & Local Storage"]
    RES & REC & RET -->|"EXTRACTED"| LLM["llm.py\n(Rate Limiter + Fallbacks)"]
    DB -.->|"INFERRED"| SQLITE[("data/dossier.db")]
    RET -.->|"INFERRED"| CHROMA[("data/vectors/")]
    LLM -.->|"INFERRED HTTPS"| GEMINI["Google Gemini API"]
    RES -.->|"INFERRED HTTPS"| TAVILY["Tavily Search API"]
    NET -.->|"INFERRED HTTP GET"| WEB["Public Web Pages"]
  end
```

### 2.2 What Happens Inside the Tool-Loop `StateGraph` (`research.py:_run_agent`)

In `backend/app/research.py`, both `search()` and `read()` call `_run_agent(tools, instructions, task)`. Here is the exact `StateGraph(MessagesState)` loop it compiles and runs:

```mermaid
flowchart TD
  START_A(["agent.invoke(task, recursion_limit=14)"]) --> MODEL["agent node: call_model\n(bind_tools + with_fallbacks)"]
  MODEL -->|"tools_condition -> tools"| TOOL["tools node: ToolNode(tools)\nMutates local found{} or pages{}"]
  TOOL -->|"add_edge('tools', 'agent')\n(step count < 14)"| MODEL
  MODEL -->|"tools_condition -> END"| DONE_A(["Return to search/read"])
  TOOL -->|"Hits recursion_limit=14"| REC_ERR["GraphRecursionError caught\n(keep collected found/pages)"]
  MODEL -->|"API / runtime error"| EX_ERR["Exception caught\n(log warning, run fallback)"]
  DONE_A & REC_ERR & EX_ERR --> FB{"Did agent collect\nany results?"}
  FB -->|"No"| DET["Deterministic fallback:\nweb_search(topic) or top-2 read_page()"]
  FB -->|"Yes"| CONT["Continue pipeline"]
  DET --> CONT
```

**Why this pattern is clever:**
Because `web_search` and `read_page` save their findings into Python dictionaries (`found` and `pages`) as side effects *on every tool call*, hitting `GraphRecursionError` at step 14 does **not** lose the work already done!

---

## PART 3: Implemented LangGraph `StateGraph` Pipelines

> Both `backend/app/research.py` and `backend/app/recording.py` implement `StateGraph` directly using `langgraph.graph` (`StateGraph`, `START`, `END`).

### 3.1 Research Pipeline `StateGraph` (`backend/app/research.py`)

#### Shared Graph State (`TypedDict`)
Every node reads from and writes updates back to `ResearchState`:

```python
class ResearchState(TypedDict):
    topic: str
    results: list[dict]
    sources: list[dict]
    report: str
    review: dict | None
    retries: int
```

#### Node-by-Node & Edge Flow (`flowchart TD`)

```mermaid
flowchart TD
  S(["START"]) --> N1["search node\n(StateGraph tool loop + Tavily)"]
  N1 --> C1{"len(results) > 0?"}
  C1 -->|"No (even after fallback)"| FAIL_END(["Raise RuntimeError -> jobs.run marks failed"])
  C1 -->|"Yes"| N2["read node\n(StateGraph tool loop + net.fetch_public_page + number_sources)"]
  N2 --> N4["write node\n(llm.writer_model + feedback if retry)"]
  N4 --> N5["review node\n(llm.writer_model(Review) -> 0..10 score)"]
  N5 -->|"route_after_review"| C2{"review.score < 7\nand retries < 3?"}
  C2 -->|"Yes -> 'write' (max 3 retries)"| N4
  C2 -->|"No / review is None -> END"| N6["jobs.py: save SQLite -> Chroma index"]
  N6 --> E(["status='done'"])
```

#### How the `score < 7` Rewrite Edge Works (`backend/app/research.py`)

```python
def route_after_review(state: ResearchState) -> str:
    verdict = state.get("review")
    if verdict and verdict["score"] < MIN_REVIEW_SCORE and state["retries"] < MAX_RETRIES:
        return "write"
    return END
```

- When `review_node` returns a `Review` with `score < 7` (`MIN_REVIEW_SCORE = 7`) and `retries < 3` (`MAX_RETRIES = 3`), `route_after_review` redirects back to `"write"`.
- `write_node` increments `retries` and passes `review["improvements"]` into `write()`, so the Writer fixes weak sections before the next review—stopping after at most 3 retries so the graph can never get stuck in an infinite loop.

### 3.2 Recording Pipeline `StateGraph` (`backend/app/recording.py`)

#### Shared Graph State (`TypedDict`)

```python
class RecordingState(TypedDict):
    source: str
    media: Path | None
    folder: Path
    title: str
    segments: list[dict]
    content: dict
```

#### Conditional Routing Flow (`flowchart TD`)

```mermaid
flowchart TD
  RS(["START"]) -->|"route_input"| ROUTE{"media is None?\n(Link vs. Upload)"}
  ROUTE -->|"Yes -> 'fetch'"| NF["fetch node\n(net.is_public_url + yt-dlp -> media)"]
  ROUTE -->|"No -> 'transcribe'"| NT["transcribe node\n(faster-whisper -> segments)"]
  NF --> NT
  NT --> CHK_SEG{"len(segments) > 0?"}
  CHK_SEG -->|"No"| ERR_SEG(["Raise 'No speech found' -> cleanup media"])
  CHK_SEG -->|"Yes"| NANA["analyse node\n(>200k chunking + llm.fast_model(Analysis))"]
  NANA --> NIDX["END -> jobs.py saves SQLite + Chroma index"]
  NIDX --> CLEAN["finally: delete data/media/{brief_id}/"]
```

### 3.3 RAG Q&A Flow (`retrieval.py`)

Unlike the background pipelines, `POST /api/briefs/{id}/questions` runs synchronously in FastAPI's threadpool (`main.py:122-137`) and does not loop:
1. **Guard Node (in `main.py`):** Brief exists (`404`) -> `status == "done"` (`409`) -> `GOOGLE_API_KEY` set (`400`).
2. **Retrieve Step (`retrieval.py:82`):** Chroma `similarity_search(question, k=5, filter={"brief_id": brief_id})`.
3. **Generate Step (`retrieval.py:88-98`):** Prompt with numbered passages + `history[-6:]` -> `llm.fast_model() | StrOutputParser()`.
4. **Cite & Save (`retrieval.py:99-100`, `main.py:135-137`):** Filter `cited_numbers(text)` -> persist user + assistant messages in SQLite `messages`.

---

## PART 4: State Management, Persistence & State Machines

### 4.1 How State Is Stored Across the Whole System

Even without a LangGraph `Checkpointer` (`SqliteSaver`), the app persists state across **three layers**:

1. **SQLite (`data/dossier.db` via `db.py`):**
   - `briefs` row holds `status` (`queued`, `running`, `done`, `failed`), `stage`, `detail`, `error`, and `content` JSON.
   - `messages` rows hold ordered Q&A chat history (`role`, `text`, `citations`).
2. **ChromaDB (`data/vectors/` via `retrieval.py`):**
   - Single `"passages"` collection holding `gemini-embedding-001` vectors tagged with `metadata={"brief_id": id, "i": index}`.
3. **In-Memory & Browser State:**
   - Backend: `jobs._executor` (`ThreadPoolExecutor(1)`), `llm._limiter` (`0.2 req/s`, burst `4`), `@lru_cache` singletons (`chat_model`, `embeddings`, `store`).
   - Frontend: Hash URL (`#/brief/<id>/<tab>`), `BriefView.tsx` `1500ms` poll timer while working, `Ask.tsx` optimistic `pending` message, `Progress.tsx` ETA `useRef`.

#### Entity-Relationship Diagram (`erDiagram`)

```mermaid
erDiagram
    BRIEFS ||--o{ MESSAGES : "has Q&A thread (brief_id)"
    BRIEFS ||--o{ CHROMA_PASSAGES : "indexed vectors (metadata.brief_id)"
    BRIEFS ||--o| MEDIA_FOLDER : "temp audio (deleted in finally)"

    BRIEFS {
        TEXT id PK "12-char hex ID"
        TEXT kind "research | recording"
        TEXT title "max 200 chars on insert"
        TEXT source "topic | url | filename"
        TEXT status "queued | running | done | failed"
        TEXT stage "search|read|write|review|fetch|transcribe|analyse|index"
        TEXT detail "live progress string"
        TEXT error "friendly failure reason"
        TEXT content "JSON report/analysis + passages"
        TEXT created_at "UTC ISO timestamp"
    }

    MESSAGES {
        INTEGER id PK "AUTOINCREMENT"
        TEXT brief_id FK "matches briefs.id"
        TEXT role "user | assistant"
        TEXT text "question or cited markdown"
        TEXT citations "JSON list of {n, passage}"
    }

    CHROMA_PASSAGES {
        TEXT id PK "Chroma UUID"
        TEXT page_content "~700 char chunk"
        TEXT meta_brief_id "briefs.id filter"
        INTEGER meta_i "index in content.passages"
        BLOB embedding "gemini-embedding-001"
    }

    MEDIA_FOLDER {
        PATH dir "data/media/{brief_id}/"
        FILE audio "upload.{ext} or {video_id}.{ext}"
    }
```

### 4.2 State Machines (`stateDiagram-v2`)

#### Brief Job Lifecycle (`db.py` + `jobs.py` + `main.py`)

```mermaid
stateDiagram-v2
    [*] --> queued : "POST /research | /link | /upload\ndb.create_brief() + jobs.submit()"
    queued --> running : "jobs.run() picks up on worker\nGuard: brief still exists in DB"
    queued --> deleted : "DELETE /api/briefs/{id}\nGuard: status != 'running'"
    queued --> failed : "App restarts -> db.init()\nerror='The app stopped while this was running.'"

    running --> done : "Pipeline + Chroma index succeed\nSave content+title, clear stage/detail"
    running --> failed : "Unhandled exception in jobs.run()\njobs.explain(exc) -> error"
    running --> failed : "App crashes -> db.init()\nerror='The app stopped while this was running.'"

    done --> deleted : "DELETE /api/briefs/{id}\nretrieval.remove() + db.delete_brief()"
    failed --> deleted : "DELETE /api/briefs/{id}\nretrieval.remove() + db.delete_brief()"
    deleted --> [*]
```

#### LangGraph Agent Sub-Loop State (`research.py:_run_agent`)

```mermaid
stateDiagram-v2
    [*] --> ModelTurn : "StateGraph(MessagesState).invoke(task, recursion_limit=14)"
    ModelTurn --> ToolCall : "tools_condition -> 'tools' (web_search or read_page)"
    ToolCall --> ModelTurn : "ToolNode saves result to found/pages & returns (steps < 14)"
    ModelTurn --> AgentDone : "tools_condition -> END (no tool_calls)"
    ToolCall --> GuardExit : "steps == 14 -> GraphRecursionError caught"
    ModelTurn --> GuardExit : "Model error -> with_fallbacks or Exception caught"
    AgentDone --> [*] : "Fallback check: run direct call if found/pages still empty"
    GuardExit --> [*] : "Fallback check: keep partial results or run direct call"
```

### 4.3 Current SQLite `db.init()` vs. LangGraph `SqliteSaver` Checkpointing

- **What happens today:** `jobs._executor` keeps waiting jobs in RAM and `StateGraph` runs in memory (`db.py` persists job status/stage/content); on restart, `db.init()` marks all `queued` / `running` rows as `failed`.
- **Optional Checkpointer Upgrade (`[Not yet added]`):** Passing `checkpointer=SqliteSaver(...)` to `graph.compile()` keyed by `thread_id=brief_id` would let interrupted jobs resume from the last finished node instead of restarting.

---

## PART 5: Security, Fallbacks, Performance & Testing

1. **Security Controls (`main.py`, `net.py`, `Prose.tsx`):**
   - `TrustedHostMiddleware` restricts `Host` to `localhost`, `127.0.0.1`, `testserver`.
   - `block_other_sites` blocks cross-origin `POST`/`DELETE` requests (`403`).
   - `net.is_public_url()` resolves DNS (`socket.getaddrinfo`) and enforces `ip.is_global`; `fetch_public_page()` checks up to 4 manual redirects (`allow_redirects=False`). *(Known gaps: DNS-rebinding TOCTOU between `is_public_url` and `requests.get`, plus `yt-dlp` handling its own redirects.)*
   - `create_from_upload` strips client folder paths (`upload.<ext>`). *(Known gap: checks nullable `file.size` instead of counting streamed bytes.)*
   - `Prose.tsx` sets `disallowedElements={["img"]}` so malicious webpages cannot embed tracking images.
2. **Model Resilience (`llm.py`, `research.py`):**
   - `InMemoryRateLimiter(0.2 req/s, max_bucket_size=4)` prevents bursting past Gemini free-tier limits.
   - `llm.fast_model()`, `writer_model()`, and `_run_agent()`'s `bind_tools()` model use `.with_fallbacks(...)` across `BACKUP_MODELS`.
   - `jobs.py:51` saves `content` to SQLite *before* `retrieval.index()` so Chroma/embedding failures don't discard the report.
3. **Memory & Frontend Performance:**
   - `ThreadPoolExecutor(max_workers=1)` and `del model; gc.collect()` in `transcribe.py` cap RAM/VRAM during `faster-whisper` (`large-v3-turbo`).
   - `.evidence li { content-visibility: auto; }` in `styles.css` speeds up long transcripts.
4. **Tests (`backend/tests/test_app.py`):**
   - `pytest backend -v` ran **17 passed in 5.95s** (API validation, missing keys, SSRF private IPs, upload path safety, failed review keeping report, citation parsing, CSRF origin blocking, and `score < 7` max-3 rewrite loop + `score >= 7` early stop).
   - Untested areas: `retrieval.py` (ChromaDB), `transcribe.py` (`faster-whisper`), `net.fetch_public_page` redirects, `DELETE` routes, and React frontend tests.

---

## PART 6: LangGraph-Focused Interview Q&A (12 Questions)

#### Q1. How is LangGraph used in this project?
- **Model Answer:** "Both pipelines are built with LangGraph `StateGraph`. In `backend/app/research.py`, `_run_agent()` builds a `StateGraph(MessagesState)` with an `agent` node (`bind_tools` + `.with_fallbacks`), a `ToolNode`, and `tools_condition` (`recursion_limit=14`, catching `GraphRecursionError`). The outer `research.run()` builds a `StateGraph(ResearchState)` (`search -> read -> write -> review`) with a conditional rewrite edge when `score < 7` (max 3 retries). And `recording.run()` builds a `StateGraph(RecordingState)` routing conditionally between `fetch` and `transcribe`."
- **Files:** `backend/app/research.py`, `backend/app/recording.py`.

#### Q2. Why use `StateGraph(MessagesState)` with `ToolNode` instead of `create_agent`?
- **Model Answer:** "Writing `StateGraph(MessagesState)` explicitly gives us full control over the `call_model` node, `ToolNode`, `tools_condition`, and model fallback chains (`bind_tools` + `.with_fallbacks`) without relying on high-level LangChain agent wrappers—and fits naturally alongside our outer `ResearchState` and `RecordingState` graphs."
- **Files:** `backend/app/research.py`.

#### Q3. Walk me through your `ResearchState` schema and conditional edges.
- **Model Answer:** "`ResearchState` is a `TypedDict` holding `topic`, `results`, `sources`, `report`, `review`, and `retries`. Nodes are `search`, `read`, `write`, and `review`. After `review`, `route_after_review` checks `verdict['score'] < 7 and state['retries'] < 3`: if true, it redirects back to `write` passing `review['improvements']` and incrementing `retries`; otherwise it finishes at `END`—so it never gets stuck in an infinite loop."
- **Files:** `backend/app/research.py`, `backend/tests/test_app.py`.

#### Q4. What happens if the tool-loop `StateGraph` hits `recursion_limit=14`? Why isn't the work lost?
- **Model Answer:** "Each tool (`web_search` and `read_page`) writes results directly into a closure dict (`found` or `pages`) on every call. `_run_agent()` catches `GraphRecursionError` and returns control to `search()` or `read()`, which keeps everything already gathered—and if nothing was collected yet, triggers a deterministic fallback (`web_search(topic)` or top-2 `read_page`)."
- **Files:** `backend/app/research.py`.

#### Q5. How do model fallbacks work across nodes?
- **Model Answer:** "In `_run_agent()`, each candidate model binds the tools (`llm.chat_model(m).bind_tools(tools)`) and chains `.with_fallbacks(...)`. For structured outputs (`recording.analyse()`, `research.review()`) and report/Q&A generation, `llm._chain()` uses `.with_fallbacks(models[1:]).with_retry(stop_after_attempt=2)`."
- **Files:** `backend/app/research.py`, `backend/app/llm.py`.

#### Q6. How is progress tracked in the UI while background stages run?
- **Model Answer:** "`jobs.run()` passes a `progress(stage, detail)` callback that updates SQLite `briefs.stage` and `briefs.detail` (up to 200 chars). On the frontend, `BriefView.tsx` polls `GET /api/briefs/{id}` every `1500ms` while `status` is `queued` or `running`, and `Progress.tsx` highlights the matching stage step and audio waveform."
- **Files:** `backend/app/jobs.py:35-36`, `frontend/src/BriefView.tsx:44-54`, `frontend/src/Progress.tsx`.

#### Q7. How does crash recovery work today vs. using a LangGraph `SqliteSaver` checkpointer?
- **Model Answer:** "Today, `db.init()` runs during FastAPI `lifespan` startup and marks any `queued` or `running` briefs as `failed` (`'The app stopped while this was running.'`). If we migrated `research.run()` to a `StateGraph` with LangGraph's `SqliteSaver` keyed by `thread_id=brief_id`, each finished node would checkpoint state so interrupted jobs could resume from the last completed node."
- **Files:** `backend/app/db.py:46-53`, `backend/app/main.py:21-24`.

#### Q8. Why does `jobs.py` run a 1-worker `ThreadPoolExecutor` alongside a process-wide `InMemoryRateLimiter`?
- **Model Answer:** "`ThreadPoolExecutor(max_workers=1)` guarantees only one heavy job (like `faster-whisper` `large-v3-turbo`) occupies RAM/VRAM at a time. Meanwhile, `InMemoryRateLimiter(0.2 req/s, burst 4)` in `llm.py` paces Gemini calls across both the background worker and synchronous Q&A requests on FastAPI's threadpool."
- **Files:** `backend/app/jobs.py:11`, `backend/app/llm.py:10`, `backend/app/transcribe.py:38-50`.

#### Q9. How are Q&A citations grounded and mapped back to exact passages or timestamps?
- **Model Answer:** "`retrieval.answer()` queries ChromaDB for the top 5 passage chunks matching `filter={'brief_id': brief_id}`, feeds them as numbered context with the last 6 chat turns, runs `cited_numbers()` regex on the reply, and saves `[{"n", "passage"}]` in SQLite `messages.citations`. Clicking a citation in `Prose.tsx` jumps to `Passages` or `Transcript` and scrolls the highlighted `<li>` into view."
- **Files:** `backend/app/retrieval.py:49-52, 79-100`, `frontend/src/Prose.tsx`, `frontend/src/Ask.tsx`, `frontend/src/BriefView.tsx`.

#### Q10. What happens if `review()` or `retrieval.index()` fails at the end of a research run?
- **Model Answer:** "`research.run()` wraps `review()` in `try/except` and stores `review: None` if the critic fails, preserving the report. Next, `jobs.py:51` saves `content` and `passages` to SQLite *before* calling `retrieval.index()`, so even if embeddings or Chroma fail, the generated report is never lost."
- **Files:** `backend/app/research.py:173-179`, `backend/app/jobs.py:50-54`, `backend/tests/test_app.py:83-92`.

#### Q11. What guardrails does the project have?
- **Model Answer:** "Four layers: (1) **Loop guardrail:** `recursion_limit=14` + `GraphRecursionError` stops runaway tool loops; (2) **Network guardrail (SSRF):** `net.is_public_url()` and `fetch_public_page()` block private/local/metadata IPs across up to 4 redirects; (3) **Prompt-injection & UI guardrails:** system prompts treat pages and transcripts strictly as data, and `Prose.tsx` disables `<img>` tags; (4) **Schema guardrails:** Pydantic `Analysis` and `Review` (`0–10` score) enforce structured outputs."
- **Files:** `backend/app/research.py:41-42`, `backend/app/net.py:10-37`, `frontend/src/Prose.tsx:17`, `backend/app/recording.py:23-28`.

#### Q12. Did you use Human-in-the-Loop (`interrupt()`)? Why or why not?
- **Model Answer:** "No—jobs run asynchronously in the background (`ThreadPoolExecutor(1)`) so the user can close or leave the page while work finishes (`Progress.tsx`). Instead of pausing mid-run, human verification happens after generation via the `0–10` Critic review, the `Sources` read/snippet status, and clickable RAG citations."
- **Files:** `backend/app/jobs.py:11`, `frontend/src/Progress.tsx:74`, `frontend/src/BriefView.tsx:218-252`.

---

## PART 7: Interactive Archify Diagrams (`deepdive-archify.html`)

The standalone **Archify** explainer (`deepdive-archify.html`, generated via `tt-a1i/archify` with automated `validate`, `deliver`, and `check` gates passing) packs four interactive diagrams (`System Architecture`, `Topic Research & Recording Workflow`, `Brief Lifecycle`, and `SQLite + ChromaDB ERD`), clickable step-by-step highlights, and pinned source snippets from commit `86601ff`.

### 7.1 Real LangGraph Code (`backend/app/research.py`)

```python
def _run_agent(tools: list, instructions: str, task: str) -> None:
    models = [llm.chat_model(m).bind_tools(tools) for m in (config.FAST_MODEL, *config.BACKUP_MODELS)]
    model = models[0].with_fallbacks(models[1:])

    def call_model(state: MessagesState) -> dict:
        return {"messages": [model.invoke([("system", instructions), *state["messages"]])]}

    graph = StateGraph(MessagesState)
    graph.add_node("agent", call_model)
    graph.add_node("tools", ToolNode(tools))
    graph.add_edge(START, "agent")
    graph.add_conditional_edges("agent", tools_condition)
    graph.add_edge("tools", "agent")
    agent = graph.compile()
    try:
        agent.invoke({"messages": [("user", task)]}, config={"recursion_limit": 14})
    except GraphRecursionError:
        pass
    except Exception:
        log.warning("An agent could not run", exc_info=True)
```

### 7.2 Implemented LangGraph Summary

| Aspect | Implementation in Code |
| --- | --- |
| Inner `search` & `read` tools | `StateGraph(MessagesState)` + `ToolNode` + `tools_condition` (`recursion_limit=14`) |
| Outer 4-step pipeline | `StateGraph(ResearchState)` (`search -> read -> write -> review`) |
| Low-score report loop | `route_after_review`: `score < 7` and `retries < 3` -> `"write"` |
| Recording routing | `StateGraph(RecordingState)` (`START -> fetch|transcribe -> analyse -> END`) |

### 7.3 Embedded Interactive Archify Viewer

<!-- ARCHIFY_EMBED -->
