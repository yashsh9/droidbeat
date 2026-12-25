import { useState } from "react";
import { getAppFrames, type Frames } from "./api";
import { Chart } from "./Chart";
import { ms, percent } from "./format";
import { framesBetween, slowFrameTime, type FrameCounts } from "./recording";
import { Ticker } from "./Ticker";
import { usePoll } from "./usePoll";

const SLOTS = 60;
const WINDOW_SECONDS = 20;
/** A longer pause means the app left the screen, so the totals can't be compared across it. */
const MAX_GAP_MS = 10_000;

type Reading = Frames & { at: number };

type Props = { serial: string; pkg: string; onScreen: boolean; onFrames: (from: number, to: number, counts: FrameCounts) => void };

export function Smoothness({ serial, pkg, onScreen, onFrames }: Props) {
  const [history, setHistory] = useState<Reading[]>([]);
  const [error, setError] = useState("");

  usePoll(
    onScreen ? pkg : null,
    2000,
    () => getAppFrames(serial, pkg),
    (frames) => {
      setError("");
      if (!frames) return;
      const next = { ...frames, at: Date.now() };
      const last = history.at(-1);
      if (last && last.pid === next.pid && last.drawn <= next.drawn && next.at - last.at < MAX_GAP_MS) {
        setHistory([...history, next].slice(-SLOTS - 1));
        onFrames(last.at, next.at, framesBetween(last, next));
      } else setHistory([next]);
    },
    setError,
  );

  const perSecond = history.slice(1).map((r, i) => ((r.late - history[i].late) * 1000) / (r.at - history[i].at));
  const max = Math.max(10, Math.ceil(Math.max(0, ...perSecond) / 10) * 10);

  const last = history.at(-1);
  const first = last && history.find((r) => last.at - r.at <= WINDOW_SECONDS * 1000);
  const recent = onScreen && last && first && last !== first ? framesBetween(first, last) : undefined;
  const slow = recent && slowFrameTime(recent);

  return (
    <section className="card">
      <div className="card-head">
        <span className="muted">Smoothness</span>
        <div className="readings">
          {slow !== undefined && (
            <span className="muted">
              95% of frames within <b><Ticker value={slow} format={ms} /></b>
            </span>
          )}
          <strong>{recent?.drawn ? <><Ticker value={(recent.late / recent.drawn) * 100} format={percent} /> late</> : "–"}</strong>
        </div>
      </div>
      <Chart label="Late frames per second over time" values={perSecond} tick={last?.at ?? 0} pace={2200} slots={SLOTS} max={max} maxLabel={`${max} late per second`} color="var(--smooth)" />
      {!onScreen && <p className="muted hint">Updates while the app is on screen.</p>}
      {recent?.drawn === 0 && (
        <p className="muted hint">No new frames. That's normal when nothing moves. Games and Flutter apps don't report theirs.</p>
      )}
      {error && <p className="error">Couldn't read this app's frames. {error}</p>}
    </section>
  );
}
