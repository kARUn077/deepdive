import { AudioLines, Globe, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, DEMO, displayTitle, REPO_URL, type BriefSummary, type Health } from "./api";
import BriefView from "./BriefView";
import DemoStart from "./DemoStart";
import NewBrief from "./NewBrief";

const idFromHash = () => window.location.hash.match(/^#\/brief\/(\w+)/)?.[1] ?? null;

export const openBrief = (id: string | null) => {
  window.location.hash = id ? `/brief/${id}` : "";
};

export default function App() {
  const [selected, setSelected] = useState(idFromHash);
  const [briefs, setBriefs] = useState<BriefSummary[]>([]);
  const [health, setHealth] = useState<Health | null>(null);

  const refresh = useCallback(() => {
    api.list().then(setBriefs).catch(() => {});
  }, []);

  useEffect(() => {
    const onHash = () => setSelected(idFromHash());
    window.addEventListener("hashchange", onHash);
    api.health().then(setHealth).catch(() => {});
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(refresh, [refresh, selected]);

  return (
    <div className="shell">
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault(); // the hash is used for routing
          document.getElementById("main")?.focus();
        }}
      >
        Skip to content
      </a>
      <nav className="library" aria-label="Your briefs">
        <a className="wordmark" href="#" translate="no">
          DeepDive AI
        </a>
        <button className="button primary" onClick={() => openBrief(null)}>
          {!DEMO && <Plus aria-hidden="true" size={18} />}
          {DEMO ? "Home" : "New brief"}
        </button>
        {briefs.length === 0 ? (
          <p className="muted">Briefs you create are kept here.</p>
        ) : (
          <ul>
            {briefs.map((brief) => (
              <li key={brief.id}>
                <a
                  href={`#/brief/${brief.id}`}
                  aria-current={brief.id === selected ? "page" : undefined}
                >
                  <span className="item-title">{displayTitle(brief.title)}</span>
                  <span className="item-meta">
                    <span>
                      {brief.kind === "research" ? (
                        <Globe aria-hidden="true" size={13} />
                      ) : (
                        <AudioLines aria-hidden="true" size={13} />
                      )}
                      {brief.kind === "research" ? "Topic" : "Recording"}
                    </span>
                    {brief.status === "failed" && <em className="bad">Failed</em>}
                    {(brief.status === "running" || brief.status === "queued") && (
                      <em className="busy">Working</em>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {DEMO && (
          <p className="demo-note">
            Demo with saved sample results. <a href={REPO_URL}>Get the code on GitHub</a>
          </p>
        )}
      </nav>

      {selected ? (
        <BriefView key={selected} id={selected} onChange={refresh} />
      ) : DEMO ? (
        <DemoStart />
      ) : (
        <NewBrief health={health} />
      )}
    </div>
  );
}
