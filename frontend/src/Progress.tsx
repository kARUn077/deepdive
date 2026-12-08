import { useRef } from "react";
import type { Brief } from "./api";

const STAGES = {
  research: [
    ["search", "Search"],
    ["read", "Read"],
    ["write", "Write"],
    ["review", "Review"],
    ["index", "Index"],
  ],
  recording: [
    ["fetch", "Fetch audio"],
    ["transcribe", "Transcribe"],
    ["analyse", "Analyse"],
    ["index", "Index"],
  ],
};

const BARS = Array.from({ length: 72 }, (_, i) =>
  Math.round(22 + 78 * Math.abs(Math.sin(i * 0.47) * Math.cos(i * 0.19))),
);

/** Estimates time left from how fast the percentage has moved since this page started watching. */
function useMinutesLeft(percent: number | null) {
  const first = useRef<{ percent: number; time: number } | null>(null);
  if (percent === null) return null;
  first.current ??= { percent, time: Date.now() };
  const gained = percent - first.current.percent;
  if (gained < 2) return null;
  return Math.max(1, Math.round(((Date.now() - first.current.time) / gained) * (100 - percent) / 60000));
}

export default function Progress({ brief }: { brief: Brief }) {
  const stages = STAGES[brief.kind].filter(
    ([key]) => key !== "fetch" || brief.source.startsWith("http"),
  );
  const index = stages.findIndex(([key]) => key === brief.stage);
  const match = brief.stage === "transcribe" ? brief.detail.match(/(\d+)%/) : null;
  const percent = match ? Number(match[1]) : null;
  const minutes = useMinutesLeft(percent);

  return (
    <section className="progress" aria-live="polite">
      <ol className="track">
        {stages.map(([key, label], i) => (
          <li
            key={key}
            className={i < index ? "past" : i === index ? "now" : ""}
            aria-current={i === index ? "step" : undefined}
          >
            {label}
          </li>
        ))}
      </ol>

      {percent !== null && (
        <>
          <p className="percent">
            <strong>{percent}%</strong>
            {minutes !== null && <span>about {minutes} min left</span>}
          </p>
          <div className="wave" aria-hidden="true">
            {BARS.map((height, i) => (
              <i key={i} className={i / BARS.length < percent / 100 ? "heard" : ""} style={{ height: `${height}%` }} />
            ))}
          </div>
        </>
      )}

      <p className="detail">
        {brief.status === "queued" ? "Waiting for the brief before this one" : brief.detail}
      </p>
      <p className="detail">You can leave this page. The work carries on while the app is running.</p>
    </section>
  );
}
