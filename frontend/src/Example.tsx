import { AudioLines, FileText, Globe } from "lucide-react";
import { useState } from "react";
import type { Kind } from "./api";

const SAMPLES = {
  recording: {
    title: "Release planning",
    entries: [
      { note: "The release moves to Monday.", source: "12:04", before: "If the beta holds up, ", quote: "we ship on Monday", after: ", not Friday." },
      { note: "Priya owns the release notes.", source: "12:19", before: "Agreed. ", quote: "Priya will write the release notes", after: " before then." },
      { note: "Android testing needs an owner.", source: "12:41", before: "I still don’t know ", quote: "who tests the Android build", after: "." },
    ],
  },
  research: {
    title: "Language models on phones",
    entries: [
      { note: "Quantised models fit on phones.", source: "Source 1", before: "In our tests, ", quote: "four-bit weights fit in phone memory", after: " with modest quality loss." },
      { note: "Short tasks answer faster locally.", source: "Source 2", before: "For short prompts, ", quote: "local replies arrive sooner", after: " than a server round trip." },
      { note: "Hard tasks still go to a server.", source: "Source 3", before: "Most shipping apps ", quote: "send hard requests to the cloud", after: " as a fallback." },
    ],
  },
};

export default function Example({ kind }: { kind: Kind }) {
  const [active, setActive] = useState(0);
  const { title, entries } = SAMPLES[kind];
  const entry = entries[active];
  const SourceIcon = kind === "research" ? Globe : AudioLines;

  return (
    <section className="example" aria-labelledby="example-title">
      <div className="example-label"><FileText aria-hidden="true" size={16} /> Example brief</div>
      <h2 id="example-title">{title}</h2>
      <ol className="example-notes">
        {entries.map(({ note }, index) => (
          <li key={note}>
            <button
              type="button"
              aria-pressed={index === active}
              aria-controls="example-evidence"
              onClick={() => setActive(index)}
            >
              <span aria-hidden="true">{index + 1}</span>
              {note}
            </button>
          </li>
        ))}
      </ol>
      <div className="example-evidence" id="example-evidence" aria-live="polite">
        <div className="excerpt-label"><SourceIcon aria-hidden="true" size={16} /> {entry.source}</div>
        <blockquote>{entry.before}<mark>{entry.quote}</mark>{entry.after}</blockquote>
      </div>
      <p className="example-tip">Select a finding to see its evidence.</p>
    </section>
  );
}
