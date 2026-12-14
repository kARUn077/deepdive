import { AudioLines, BookOpen, ChevronDown, Globe, Layers3, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, DEMO, displayTitle, REPO_URL, type BriefSummary, type Health } from "./api";
import BriefView from "./BriefView";
import DemoStart from "./DemoStart";
import NewBrief from "./NewBrief";

const idFromHash = () => window.location.hash.match(/^#\/brief\/(\w+)/)?.[1] ?? null;
const STATUS = { failed: "Failed", queued: "Queued", running: "In progress", done: "" };

export function openBrief(id: string | null) {
  window.location.hash = id ? "/brief/" + id : "";
}

export default function App() {
  const [selected, setSelected] = useState(idFromHash);
  const [briefs, setBriefs] = useState<BriefSummary[] | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [libraryError, setLibraryError] = useState("");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const libraryTitle = DEMO ? "Sample briefs" : "Your briefs";

  const refresh = useCallback(() => {
    api.list().then(
      (items) => {
        setBriefs(items);
        setLibraryError("");
      },
      (error: Error) => setLibraryError(error.message),
    );
  }, []);

  useEffect(() => {
    function onHash() {
      setSelected(idFromHash());
      setLibraryOpen(false);
    }

    window.addEventListener("hashchange", onHash);
    api.health().then(setHealth).catch(() => {});
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    refresh();
  }, [refresh, selected]);

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(event) => {
        event.preventDefault();
        document.getElementById("main")?.focus();
      }}>
        Skip to content
      </a>
      <aside className="rail">
        <div className="rail-top">
          <a className="wordmark" href="#" onClick={() => setLibraryOpen(false)} translate="no">
            <span className="brand-mark"><Layers3 aria-hidden="true" size={20} /></span>
            DeepDive AI
          </a>
          <a className="button primary new-brief" href="#" onClick={() => setLibraryOpen(false)}>
            {DEMO ? <BookOpen aria-hidden="true" size={18} /> : <Plus aria-hidden="true" size={19} />}
            <span>{DEMO ? "Sample home" : "New brief"}</span>
          </a>
        </div>
        <button
          className="library-toggle"
          type="button"
          aria-expanded={libraryOpen}
          aria-controls="library"
          onClick={() => setLibraryOpen(!libraryOpen)}
        >
          <span>{libraryTitle}</span>
          <ChevronDown aria-hidden="true" size={17} />
        </button>
        <nav className={"library" + (libraryOpen ? " open" : "")} id="library" aria-label={libraryTitle}>
          <h2>{libraryTitle}</h2>
          {libraryError && (
            <div className="library-error" role="status">
              <p>{libraryError}</p>
              <button type="button" className="text-button" onClick={refresh}>Retry</button>
            </div>
          )}
          {!libraryError && !briefs && <p className="library-empty">Loading briefs…</p>}
          {briefs?.length === 0 && <p className="library-empty">Briefs you create will appear here.</p>}
          {briefs && briefs.length > 0 && (
            <ul>
              {briefs.map((brief) => {
                const Icon = brief.kind === "research" ? Globe : AudioLines;
                return (
                  <li key={brief.id}>
                    <a
                      href={"#/brief/" + brief.id}
                      aria-current={brief.id === selected ? "page" : undefined}
                      onClick={() => setLibraryOpen(false)}
                    >
                      <Icon aria-hidden="true" size={17} />
                      <span className="library-item">
                        <span className="item-title">{displayTitle(brief.title)}</span>
                        {STATUS[brief.status] && <span className={"item-status " + brief.status}>{STATUS[brief.status]}</span>}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>
        {DEMO && <a className="rail-link" href={REPO_URL}>Get DeepDive AI</a>}
      </aside>

      {selected ? (
        <BriefView key={selected} id={selected} onChange={refresh} />
      ) : DEMO ? (
        <DemoStart samples={briefs ?? []} />
      ) : (
        <NewBrief health={health} />
      )}
    </div>
  );
}
