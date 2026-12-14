import { AudioLines, ChevronRight, Globe } from "lucide-react";
import { type BriefSummary, displayTitle, REPO_URL } from "./api";
import Example from "./Example";

export default function DemoStart({ samples }: { samples: BriefSummary[] }) {
  return (
    <main className="home" id="main" tabIndex={-1}>
      <header className="home-header">
        <h1>Explore a brief</h1>
        <p className="lede">Open a sample to read the brief and follow its citations back to the evidence.</p>
      </header>

      <div className="home-grid">
        <section className="composer sample-library" aria-labelledby="sample-heading">
          <div className="form-heading"><h2 id="sample-heading">Sample briefs</h2></div>
          {samples.length === 0 ? (
            <p className="sample-loading" role="status">Loading samples…</p>
          ) : (
            <ul>
              {samples.map((sample) => {
                const Icon = sample.kind === "research" ? Globe : AudioLines;
                return (
                  <li key={sample.id}>
                    <a className="sample" href={"#/brief/" + sample.id}>
                      <span className="sample-icon"><Icon aria-hidden="true" size={21} /></span>
                      <span className="sample-title">
                        <strong>{displayTitle(sample.title).replace(/^Sample: /, "")}</strong>
                        {sample.kind === "research" ? "Topic research" : "Recording"}
                      </span>
                      <ChevronRight aria-hidden="true" size={17} />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="form-footer"><a className="button" href={REPO_URL}>Run DeepDive AI locally</a></div>
        </section>
        <Example kind="recording" />
      </div>
    </main>
  );
}
