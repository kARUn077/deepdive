import { AudioLines, Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type BriefSummary } from "./api";
import Example from "./Example";

export default function DemoStart() {
  const [samples, setSamples] = useState<BriefSummary[]>([]);
  useEffect(() => {
    api.list().then(setSamples);
  }, []);

  return (
    <main className="home" id="main" tabIndex={-1}>
      <section className="intro">
        <h1>
          <span>Hours of material.</span> <span>One page to read.</span>
        </h1>
        <p className="lede">
          <span translate="no">DeepDive AI</span> turns a recording or a topic into a brief and shows
          where every answer came from.
        </p>

        <div className="composer">
          <div className="fields">
            <p className="demo-lead">Open a finished sample</p>
            {samples.map((sample) => (
              <a key={sample.id} className="sample" href={`#/brief/${sample.id}`}>
                {sample.kind === "research" ? (
                  <Globe aria-hidden="true" size={22} />
                ) : (
                  <AudioLines aria-hidden="true" size={22} />
                )}
                <span>
                  <strong>{sample.title.replace(/^Sample: /, "")}</strong>
                  {sample.kind === "research" ? "Researched by 4 agents" : "From a scripted meeting recording"}
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <Example kind="recording" />
    </main>
  );
}
