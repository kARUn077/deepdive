import { Check, Circle, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { Brief } from "./api";

const STAGES = {
  research: [
    ["search", "Find sources"],
    ["read", "Read sources"],
    ["write", "Write the report"],
    ["review", "Review the draft"],
    ["index", "Prepare for questions"],
  ],
  recording: [
    ["fetch", "Get the audio"],
    ["transcribe", "Transcribe"],
    ["analyse", "Summarise"],
    ["index", "Prepare for questions"],
  ],
};

export default function Progress({ brief }: { brief: Brief }) {
  const stages = STAGES[brief.kind].filter(
    ([key]) => key !== "fetch" || brief.source.startsWith("http"),
  );
  const index = stages.findIndex(([key]) => key === brief.stage);
  const match = brief.stage === "transcribe" ? brief.detail.match(/(\d+)%/) : null;
  const percent = match ? Math.min(100, Number(match[1])) : null;
  const [first, setFirst] = useState<{ percent: number; time: number } | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);

  useEffect(() => {
    if (percent === null) return;
    const now = Date.now();
    if (!first) {
      setFirst({ percent, time: now });
      return;
    }
    const gained = percent - first.percent;
    if (gained >= 2 && percent < 100) {
      setMinutes(Math.max(1, Math.round(((now - first.time) / gained) * (100 - percent) / 60000)));
    }
  }, [first, percent]);

  return (
    <section className="progress">
      <h2>{brief.status === "queued" ? "Brief queued" : "Preparing your brief"}</h2>
      <p className="detail" role="status">
        {brief.status === "queued" ? "Waiting for the current job to finish." : brief.detail}
      </p>
      <ol className="track">
        {stages.map(([key, label], i) => {
          const Icon = i < index ? Check : i === index ? LoaderCircle : Circle;
          return (
            <li
              key={key}
              className={i < index ? "past" : i === index ? "now" : ""}
              aria-current={i === index ? "step" : undefined}
            >
              <span><Icon aria-hidden="true" size={17} className={i === index ? "spin" : ""} /></span>
              {label}
            </li>
          );
        })}
      </ol>

      {percent !== null && (
        <div className="transcription-progress">
          <p className="percent">
            <strong>{percent}% transcribed</strong>
            {minutes !== null && percent < 100 && <span>About {minutes} min left</span>}
          </p>
          <progress aria-label="Transcription progress" max={100} value={percent} />
        </div>
      )}
      <p className="hint">You can leave this page while the app is running.</p>
    </section>
  );
}
