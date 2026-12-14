import { AudioLines, FileAudio, Globe, Link2, LoaderCircle, Upload, X } from "lucide-react";
import { type DragEvent, type FormEvent, useRef, useState } from "react";
import { api, type Health } from "./api";
import { openBrief } from "./App";
import Example from "./Example";

const SOURCES = [
  { id: "upload", label: "Upload file", Icon: Upload },
  { id: "link", label: "Video link", Icon: Link2 },
  { id: "research", label: "Research topic", Icon: Globe },
] as const;

type Source = (typeof SOURCES)[number]["id"];

export default function NewBrief({ health }: { health: Health | null }) {
  const [source, setSource] = useState<Source>("upload");
  const [topic, setTopic] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  const missing = health ? [
    !health.gemini && "GOOGLE_API_KEY",
    source === "research" && !health.tavily && "TAVILY_API_KEY",
  ].filter(Boolean) : [];

  function selectFile(next: File | null) {
    setFile(next);
    setError("");
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (!sending) selectFile(event.dataTransfer.files[0] ?? null);
  }

  function inputProblem() {
    if (source === "research" && topic.trim().length < 3) return "Enter a topic with at least 3 characters.";
    if (source === "link" && !/^https?:\/\/\S+$/.test(link.trim())) return "Paste a video link that starts with https:// or http://.";
    if (source === "upload" && !file) return "Choose an audio or video file to continue.";
    return "";
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || missing.length) return;
    const problem = inputProblem();
    setError(problem);
    if (problem) {
      field.current?.focus();
      return;
    }

    setSending(true);
    try {
      const result = source === "research" ? await api.research(topic.trim())
        : source === "link" ? await api.link(link.trim())
          : await api.upload(file!);
      openBrief(result.id);
    } catch (error) {
      setError((error as Error).message);
      setSending(false);
    }
  }

  return (
    <main className="home" id="main" tabIndex={-1}>
      <header className="home-header">
        <h1>Create a brief</h1>
        <p className="lede">Turn a recording or research topic into a brief you can question and check against its sources.</p>
      </header>

      <div className="home-grid">
        <form className="composer" onSubmit={submit} noValidate>
          <div className="form-heading">
            <h2>Choose your source</h2>
            <div className="source-switch" role="group" aria-label="Source type">
              {SOURCES.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={source === id}
                  disabled={sending}
                  onClick={() => {
                    setSource(id);
                    setError("");
                  }}
                >
                  <Icon aria-hidden="true" size={18} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="fields" key={source}>
            {source === "upload" ? (
              <div className="upload-field">
                <label
                  className={"dropzone" + (dragging ? " over" : "")}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!sending) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={drop}
                >
                  <input
                    ref={field}
                    type="file"
                    name="file"
                    aria-label="Choose an audio or video file"
                    aria-describedby="source-hint"
                    accept="audio/*,video/*,.mkv,.flac"
                    disabled={sending}
                    onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                  />
                  <span className="upload-icon">
                    {file ? <FileAudio aria-hidden="true" size={25} /> : <AudioLines aria-hidden="true" size={25} />}
                  </span>
                  <strong>{file ? file.name : "Drop a recording here"}</strong>
                  <span className="file-action">{file ? "Choose a different file" : "Browse files"}</span>
                </label>
                {file && (
                  <button type="button" className="text-button remove-file" disabled={sending} onClick={() => {
                    if (field.current) field.current.value = "";
                    selectFile(null);
                  }}>
                    <X aria-hidden="true" size={15} /> Remove file
                  </button>
                )}
              </div>
            ) : (
              <>
                <label className="input-label" htmlFor={source === "link" ? "link" : "topic"}>
                  {source === "link" ? "Video URL" : "What would you like to research?"}
                </label>
                <input
                  ref={field}
                  id={source === "link" ? "link" : "topic"}
                  name={source === "link" ? "link" : "topic"}
                  type={source === "link" ? "url" : "text"}
                  autoComplete="off"
                  spellCheck={source === "research"}
                  aria-describedby="source-hint"
                  maxLength={source === "link" ? 2000 : 300}
                  placeholder={source === "link" ? "https://www.youtube.com/watch?v=…" : "How are language models used on phones?"}
                  value={source === "link" ? link : topic}
                  disabled={sending}
                  onChange={(event) => source === "link" ? setLink(event.target.value) : setTopic(event.target.value)}
                />
              </>
            )}

            <p className="hint" id="source-hint">
              {source === "research" ? "DeepDive searches for sources and cites them in your report."
                : "Transcription runs on this computer and supports English recordings."}
            </p>
            {missing.length > 0 && <p className="notice">Add {missing.join(" and ")} to the project’s .env file, then restart the app.</p>}
            {error && <p className="notice" role="alert">{error}</p>}
          </div>

          <div className="form-footer">
            <button className="button primary" disabled={sending || missing.length > 0}>
              {sending && <LoaderCircle aria-hidden="true" size={17} className="spin" />}
              {sending ? "Creating brief…" : "Create brief"}
            </button>
          </div>
        </form>

        <Example key={source === "research" ? "research" : "recording"} kind={source === "research" ? "research" : "recording"} />
      </div>
    </main>
  );
}
