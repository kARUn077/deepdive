import { ArrowLeft, AudioLines, Download, Globe, MessageSquare, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, DEMO, displayTitle, type Brief } from "./api";
import { openBrief } from "./App";
import Ask from "./Ask";
import Progress from "./Progress";
import Prose from "./Prose";

type Highlight = { tab: string; key: number } | null;

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

const tabFromHash = () => window.location.hash.split("/")[3] ?? "";

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export default function BriefView({ id, onChange }: { id: string; onChange: () => void }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [error, setError] = useState("");
  const [tab, setTabState] = useState(tabFromHash);
  // The open tab lives in the URL, so it survives a refresh and can be shared.
  const setTab = useCallback(
    (name: string) => {
      setTabState(name);
      window.history.replaceState(null, "", `#/brief/${id}/${name}`);
    },
    [id],
  );
  const [highlight, setHighlight] = useState<Highlight>(null);
  const marked = useRef<HTMLLIElement>(null);

  const load = useCallback(
    () =>
      api.get(id).then(
        (next) => {
          setBrief(next);
          setError("");
        },
        (e: Error) => setError(e.message),
      ),
    [id],
  );

  const working = brief?.status === "queued" || brief?.status === "running";

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(load, 1500);
    return () => clearInterval(timer);
  }, [working, load]);

  useEffect(() => {
    if (brief?.status === "done" || brief?.status === "failed") onChange();
  }, [brief?.status, onChange]);

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    marked.current?.focus({ preventScroll: true });
    marked.current?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  }, [highlight, tab]);

  if (!brief) {
    return (
      <main className="workspace" id="main" tabIndex={-1}>
        <a className="back-link" href="#"><ArrowLeft aria-hidden="true" size={16} /> {DEMO ? "Sample home" : "New brief"}</a>
        {error ? <p className="notice" role="alert">{error}</p> : <p className="loading" role="status">Loading brief…</p>}
      </main>
    );
  }

  const { content } = brief;
  const research = brief.kind === "research";
  const tabs = research
    ? ["Report", "Review", "Sources", "Passages"]
    : ["Summary", "Actions", "Transcript"];
  const current = tabs.includes(tab) ? tab : tabs[0];
  const evidenceTab = research ? "Passages" : "Transcript";

  function show(target: string, key: number) {
    setTab(target);
    setHighlight({ tab: target, key });
  }

  async function remove() {
    if (!window.confirm("Delete this brief? This cannot be undone.")) return;
    try {
      await api.remove(id);
      onChange();
      openBrief(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function download() {
    const b = brief!;
    const list = (items?: string[]) => items?.map((i) => `- ${i}`).join("\n") || "None.";
    const body = research
      ? `${content.report}\n\n## Sources\n\n${content.sources?.map((s) => `${s.n}. [${s.title}](${s.url})`).join("\n")}`
      : [
          content.summary,
          "## Action items",
          list(content.action_items?.map((a) => [a.task, a.owner, a.deadline].filter(Boolean).join(", "))),
          "## Decisions",
          list(content.decisions),
          "## Open questions",
          list(content.open_questions),
        ].join("\n\n");
    const url = URL.createObjectURL(new Blob([`# ${b.title}\n\n${body}\n`], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${b.title.replace(/[^\w ]+/g, "").trim().slice(0, 60) || "brief"}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const markedProps = (target: string, key: number) =>
    highlight?.tab === target && highlight.key === key ? { ref: marked, className: "marked", tabIndex: -1 } : {};

  const bullets = (items: string[] | undefined, empty: string) =>
    items?.length ? (
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    ) : (
      <p className="muted">{empty}</p>
    );

  function arrowKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = tabs.indexOf(current);
    const positions: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    const next = tabs[(positions[event.key] + tabs.length) % tabs.length];
    setTab(next);
    setHighlight(null);
    document.getElementById(`tab-${next}`)?.focus();
  }

  const KindIcon = research ? Globe : AudioLines;

  return (
    <main className="workspace" id="main" tabIndex={-1}>
      <div className="brief-toolbar">
        <a className="back-link" href="#"><ArrowLeft aria-hidden="true" size={16} /> {DEMO ? "Sample home" : "New brief"}</a>
        <div className="actions">
          {brief.status === "done" && (
            <>
              <button className="button ask-jump" onClick={() => document.getElementById("ask-title")?.focus()}>
                <MessageSquare aria-hidden="true" size={16} /> Ask
              </button>
              <button className="button" onClick={download}>
                <Download aria-hidden="true" size={16} /> Download
              </button>
            </>
          )}
          {!DEMO && brief.status !== "running" && (
            <button className="button danger" onClick={remove}>
              <Trash2 aria-hidden="true" size={16} /> Delete
            </button>
          )}
        </div>
      </div>
      <header className="brief-header">
        <span className="brief-kind"><KindIcon aria-hidden="true" size={16} /> {research ? "Topic research" : "Recording"}</span>
        <div className="heading">
          <h1>{displayTitle(brief.title)}</h1>
          <p className="facts">
            <time dateTime={brief.created_at}>{dateFormat.format(new Date(brief.created_at))}</time>
            {content.sources && <span>{count(content.sources.length, "source")}</span>}
            {content.action_items && <span>{count(content.action_items.length, "action item")}</span>}
          </p>
        </div>
      </header>

      <div className={`sheet${brief.status === "done" ? " split" : ""}`}>
        <div className="page">
          {brief.status === "done" && (
            <div className="tabs" role="tablist" aria-label="Brief contents" onKeyDown={arrowKeys}>
              {tabs.map((name) => (
                <button
                  key={name}
                  role="tab"
                  id={`tab-${name}`}
                  aria-controls="panel"
                  aria-selected={name === current}
                  tabIndex={name === current ? 0 : -1}
                  onClick={() => {
                    setTab(name);
                    setHighlight(null);
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {error && <p className="notice page-error" role="alert">{error}</p>}

          {working && <Progress brief={brief} />}

          {brief.status === "failed" && (
            <div className="failed-brief">
              <h2>This brief could not be finished</h2>
              <p>{brief.error}</p>
              <button className="button" onClick={() => openBrief(null)}>
                Start again
              </button>
            </div>
          )}

          {brief.status === "done" && (
            <article role="tabpanel" id="panel" aria-labelledby={`tab-${current}`} tabIndex={0}>
              {current === "Report" && (
                <Prose text={content.report ?? ""} onCite={(n) => show("Sources", n)} />
              )}

              {current === "Review" && !content.review && (
                <p className="muted">The reviewer could not run for this report because the AI service was busy.</p>
              )}

              {current === "Review" && content.review && (
                <>
                  <p className="score">
                    <strong>{content.review.score}</strong> out of 10
                  </p>
                  <p>{content.review.verdict}</p>
                  <h2>Strengths</h2>
                  {bullets(content.review.strengths, "None listed.")}
                  <h2>To improve</h2>
                  {bullets(content.review.improvements, "None listed.")}
                </>
              )}

              {current === "Sources" && (
                <ol className="evidence">
                  {content.sources?.map((source) => (
                    <li key={source.n} {...markedProps("Sources", source.n)}>
                      <span className="where">{source.n}</span>
                      <div>
                        <a href={source.url} target="_blank" rel="noreferrer">
                          {source.title}
                        </a>
                        <p className="muted">
                          {new URL(source.url).hostname}
                          {source.read ? ", read in full" : ", search snippet only"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              {current === "Summary" && <Prose text={content.summary ?? ""} />}

              {current === "Actions" && (
                <>
                  <h2>Action items</h2>
                  {content.action_items?.length ? (
                    <table>
                      <thead>
                        <tr>
                          <th>Task</th>
                          <th>Owner</th>
                          <th>Deadline</th>
                        </tr>
                      </thead>
                      <tbody>
                        {content.action_items.map((item) => (
                          <tr key={item.task}>
                            <td>{item.task}</td>
                            <td>{item.owner || "Not said"}</td>
                            <td>{item.deadline || "Not said"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="muted">No action items came up in this recording.</p>
                  )}
                  <h2>Decisions</h2>
                  {bullets(content.decisions, "No decisions came up.")}
                  <h2>Open questions</h2>
                  {bullets(content.open_questions, "Nothing was left open.")}
                </>
              )}

              {current === evidenceTab && (
                <ol className={`evidence${research ? " stacked" : ""}`}>
                  {content.passages?.map((passage, i) => (
                    <li key={i} {...markedProps(evidenceTab, i)}>
                      <span className="where">{passage.label}</span>
                      <p>{passage.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </article>
          )}
        </div>

        {brief.status === "done" && (
          <Ask brief={brief} onAnswered={load} onCite={(passage) => show(evidenceTab, passage)} />
        )}
      </div>
    </main>
  );
}
