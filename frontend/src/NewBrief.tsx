import { AudioLines, Globe, LoaderCircle, Upload } from "lucide-react";
import { type DragEvent, type FormEvent, useState } from "react";
import { api, type Health, type Kind } from "./api";
import { openBrief } from "./App";
import Example from "./Example";

export default function NewBrief({ health }: { health: Health | null }) {
  const [kind, setKind] = useState<Kind>("recording");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const missing = health
    ? [
        !health.gemini && "GOOGLE_API_KEY",
        kind === "research" && !health.tavily && "TAVILY_API_KEY",
      ].filter(Boolean)
    : [];

  /** What still needs doing before the form can be sent, if anything. */
  function problem() {
    if (kind === "research") return text.trim().length < 3 ? "Type a topic of at least 3 characters." : "";
    if (file) return "";
    return /^https?:\/\/\S+$/.test(text.trim())
      ? ""
      : "Paste a video link that starts with http, or choose a file.";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const missingInput = problem();
    setError(missingInput);
    if (missingInput) {
      document.getElementById(kind === "research" ? "topic" : "link")?.focus();
      return;
    }
    setSending(true);
    try {
      const { id } =
        kind === "research"
          ? await api.research(text.trim())
          : file
            ? await api.upload(file)
            : await api.link(text.trim());
      openBrief(id);
    } catch (e) {
      setError((e as Error).message);
      setSending(false);
    }
  }

  function switchTo(next: Kind) {
    setKind(next);
    setText("");
    setFile(null);
    setError("");
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    setFile(event.dataTransfer.files[0] ?? null);
    setText("");
  }

  return (
    <main className="home" id="main" tabIndex={-1}>
      <section className="intro">
        <h1>
          <span>Hours of material.</span> <span>One page to read.</span>
        </h1>
        <p className="lede">
          Give <span translate="no">DeepDive AI</span> a recording or a topic. It writes the brief and shows you where every answer
          came from.
        </p>

        <form className="composer" onSubmit={submit} noValidate>
          <div className="switch" role="group" aria-label="Start from">
            <button type="button" aria-pressed={kind === "recording"} onClick={() => switchTo("recording")}>
              <AudioLines aria-hidden="true" size={18} />
              A recording
            </button>
            <button type="button" aria-pressed={kind === "research"} onClick={() => switchTo("research")}>
              <Globe aria-hidden="true" size={18} />
              A topic
            </button>
          </div>

          <div className="fields">
            {kind === "research" ? (
              <>
                <label htmlFor="topic">What do you want researched?</label>
                <input
                  id="topic"
                  name="topic"
                  autoComplete="off"
                  value={text}
                  maxLength={300}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="How are small language models used on phones…"
                />
                <p className="hint">
                  4 agents take turns: search, read, write and review.
                </p>
              </>
            ) : (
              <>
                <label htmlFor="link">Video link</label>
                <input
                  id="link"
                  name="link"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setFile(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=…"
                />
                <label
                  className={`dropzone${dragging ? " over" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={drop}
                >
                  <input
                    type="file"
                    name="file"
                    accept="audio/*,video/*,.mkv"
                    onChange={(e) => {
                      setFile(e.target.files?.[0] ?? null);
                      setText("");
                    }}
                  />
                  <Upload aria-hidden="true" size={20} />
                  {file ? <strong>{file.name}</strong> : "Or drop an audio or video file here"}
                </label>
                <p className="hint">
                  {health?.transcriber === "gemini"
                    ? "English only, transcribed by Google Gemini. Short recordings work best, and video links may be blocked on this server."
                    : "English only, transcribed on this computer. A one-hour recording can take around 20 minutes."}
                </p>
              </>
            )}

            {missing.length > 0 && (
              <p className="notice">
                Add {missing.join(" and ")} to the .env file in the project folder, then restart.
              </p>
            )}
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}

            <button className="button primary large" disabled={sending || missing.length > 0}>
              {sending && <LoaderCircle aria-hidden="true" size={18} className="spin" />}
              {sending ? "Starting…" : "Create brief"}
            </button>
          </div>
        </form>
      </section>

      <Example key={kind} kind={kind} />
    </main>
  );
}
