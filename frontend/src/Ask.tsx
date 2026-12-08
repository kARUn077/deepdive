import { ArrowUp } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, type Brief } from "./api";
import Prose from "./Prose";

interface Props {
  brief: Brief;
  onAnswered: () => Promise<unknown>;
  onCite: (passage: number) => void;
}

export default function Ask({ brief, onAnswered, onCite }: Props) {
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [brief.messages.length, pending]);

  async function send(text: string) {
    if (!text || pending) return;
    setPending(text);
    setQuestion("");
    setError("");
    try {
      await api.ask(brief.id, text);
      await onAnswered();
    } catch (e) {
      setError((e as Error).message);
      setQuestion(text);
    }
    setPending("");
  }

  const suggestions =
    brief.kind === "research"
      ? ["What is the strongest finding?", "Where do the sources disagree?"]
      : ["What was agreed?", "What should happen next?"];

  return (
    <aside className="ask" aria-label="Ask about this brief">
      <h2>Ask this brief</h2>
      <div className="thread" aria-live="polite">
        {brief.messages.length === 0 && !pending && (
          <>
            <p className="muted">Answers come only from this brief’s own material.</p>
            {suggestions.map((s) => (
              <button key={s} className="suggestion" onClick={() => send(s)}>
                {s}
              </button>
            ))}
          </>
        )}

        {brief.messages.map((message, i) => (
          <div key={i} className={`message ${message.role}`}>
            {message.role === "user" ? (
              <p>{message.text}</p>
            ) : (
              <Prose
                text={message.text}
                onCite={(n) => {
                  const hit = message.citations.find((c) => c.n === n);
                  if (hit) onCite(hit.passage);
                }}
              />
            )}
          </div>
        ))}

        {pending && (
          <>
            <div className="message user">
              <p>{pending}</p>
            </div>
            <p className="muted">Looking through the passages…</p>
          </>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          send(question.trim());
        }}
      >
        <input
          aria-label="Your question"
          name="question"
          autoComplete="off"
          value={question}
          maxLength={2000}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What was the main point…"
        />
        <button className="button primary send" aria-label="Ask" disabled={!!pending}>
          <ArrowUp aria-hidden="true" size={20} />
        </button>
      </form>
    </aside>
  );
}
