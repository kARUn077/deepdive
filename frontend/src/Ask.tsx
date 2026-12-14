import { ArrowUp, MessageSquare } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, DEMO, REPO_URL, type Brief } from "./api";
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
  const thread = useRef<HTMLDivElement>(null);
  const hasActivity = Boolean(pending || error);

  useEffect(() => {
    const scroll = thread.current;
    if (hasActivity && scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [hasActivity, brief.messages.length]);

  async function send(text: string) {
    if (!text || pending) return;
    setPending(text);
    setQuestion("");
    setError("");
    try {
      await api.ask(brief.id, text);
      await onAnswered();
    } catch (error) {
      setError((error as Error).message);
      setQuestion(text);
    } finally {
      setPending("");
    }
  }

  const suggestions = brief.kind === "research"
    ? ["What is the strongest finding?", "Where do the sources disagree?"]
    : ["What was agreed?", "What should happen next?"];

  return (
    <aside className="ask" aria-labelledby="ask-title">
      <header className="ask-heading">
        <MessageSquare aria-hidden="true" size={19} />
        <h2 id="ask-title" tabIndex={-1}>Ask this brief</h2>
      </header>
      <div className="thread" ref={thread} aria-live="polite">
        {!DEMO && brief.messages.length === 0 && !pending && (
          <div className="suggestions">
            <p className="muted">Ask a question about the material in this brief.</p>
            {suggestions.map((suggestion) => (
              <button key={suggestion} type="button" className="suggestion" onClick={() => send(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {brief.messages.map((message, index) => (
          <div key={index} className={"message " + message.role}>
            {message.role === "user" ? (
              <p>{message.text}</p>
            ) : (
              <Prose
                text={message.text}
                onCite={(number) => {
                  const hit = message.citations.find((citation) => citation.n === number);
                  if (hit) onCite(hit.passage);
                }}
              />
            )}
          </div>
        ))}

        {pending && (
          <>
            <div className="message user"><p>{pending}</p></div>
            <p className="muted pending-question">Looking through the passages…</p>
          </>
        )}
        {error && <p className="notice" role="alert">{error}</p>}
      </div>

      {DEMO ? (
        <p className="ask-closed">
          Select a citation to see the passage. <a href={REPO_URL}>Run the app</a> to ask your own questions.
        </p>
      ) : (
        <form onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send(question.trim());
        }}>
          <input
            aria-label="Your question"
            name="question"
            autoComplete="off"
            value={question}
            maxLength={2000}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask about this brief…"
          />
          <button className="button primary send" aria-label="Send question" disabled={!!pending || !question.trim()}>
            <ArrowUp aria-hidden="true" size={20} />
          </button>
        </form>
      )}
    </aside>
  );
}
