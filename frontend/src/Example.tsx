import { useState } from "react";
import type { Kind } from "./api";

/** An illustration of the product: marked evidence on one sheet, the note it became on another. */
const SAMPLES = {
  recording: {
    material: [
      { where: "12:04", before: "Okay, if the beta holds up, ", marked: "we ship on Monday", after: ", not Friday." },
      { where: "12:19", before: "Agreed. ", marked: "Priya will write the release notes", after: " before then." },
      { where: "12:41", before: "One thing I still don’t know is ", marked: "who tests the Android build", after: "." },
    ],
    title: "Release planning",
    notes: ["The release moves to Monday.", "Priya owns the release notes.", "Android testing has no owner yet."],
  },
  research: {
    material: [
      { where: "Source 1", before: "In our tests, ", marked: "four-bit weights fit in phone memory", after: " with modest quality loss." },
      { where: "Source 2", before: "For short prompts, ", marked: "local replies arrive sooner", after: " than a server round trip." },
      { where: "Source 3", before: "Most shipping apps ", marked: "send hard requests to the cloud", after: " as a fallback." },
    ],
    title: "Language models on phones",
    notes: ["Quantised models fit on phones.", "Short tasks answer faster locally.", "Hard tasks still go to a server."],
  },
};

export default function Example({ kind }: { kind: Kind }) {
  const sample = SAMPLES[kind];
  // Which note line the visitor is pointing at; its source lights up.
  const [active, setActive] = useState<number | null>(null);
  return (
    <figure className="example">
      <div className="raw">
        {sample.material.map((line, i) => (
          <p key={line.where} className={active === null ? "" : active === i ? "lit" : "dim"}>
            <span className="where">{line.where}</span>
            {line.before}
            <mark style={{ animationDelay: `${0.3 + i * 0.55}s` }}>{line.marked}</mark>
            <sup>{i + 1}</sup>
            {line.after}
          </p>
        ))}
      </div>
      <div className="note">
        <h2>{sample.title}</h2>
        <ul>
          {sample.notes.map((note, i) => (
            <li key={note} style={{ animationDelay: `${0.65 + i * 0.55}s` }}>
              <button
                type="button"
                aria-pressed={active === i}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
              >
                {note}
                <sup className="cite">{i + 1}</sup>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <figcaption>An example. Point at a line in the note to see where it came from.</figcaption>
    </figure>
  );
}
