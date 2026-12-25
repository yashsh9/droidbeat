import { useState } from "react";
import { clock, cpuMax, mb, memoryMax, ms, percent } from "./format";
import { Plot } from "./Plot";
import { deleteRecording, loadRecordings, summarize, type Point } from "./recording";

type Row = { label: string; key: keyof ReturnType<typeof summarize>; format: (v: number) => string; neutral?: boolean };

const points = (v: number) => `${v.toFixed(1)} pts`;
const signedMb = (v: number) => `${v > 0 ? "+" : ""}${mb(v)}`;

const ROWS: Row[] = [
  { label: "CPU average", key: "cpuAverage", format: percent },
  { label: "CPU peak", key: "cpuPeak", format: percent },
  { label: "Memory average", key: "memoryAverage", format: mb },
  { label: "Memory peak", key: "memoryPeak", format: mb },
  { label: "Memory change, start to finish", key: "memoryGrowth", format: signedMb },
  { label: "Late frames", key: "late", format: percent },
  { label: "95% of frames within", key: "slow", format: ms },
  { label: "Whole phone CPU average", key: "phoneCpu", format: percent, neutral: true },
];

const lateMax = (values: number[]) => Math.max(10, Math.ceil(Math.max(0, ...values) / 10) * 10);

const PLOTS: { label: string; key: "cpu" | "memory" | "late"; color: string; max: (v: number[]) => number; format: (v: number) => string }[] = [
  { label: "CPU, share of the whole phone", key: "cpu", color: "var(--cpu)", max: cpuMax, format: (v) => `${v}%` },
  { label: "Memory", key: "memory", color: "var(--memory)", max: memoryMax, format: mb },
  { label: "Smoothness", key: "late", color: "var(--smooth)", max: lateMax, format: (v) => `${v} late per second` },
];

const when = (id: number) => new Date(id).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

function Change({ row, before, after }: { row: Row; before?: number; after?: number }) {
  if (before === undefined || after === undefined) return <td>–</td>;
  const size = row.format === percent ? points : row.format === signedMb ? mb : row.format;
  const text = size(Math.abs(after - before));
  if (text === size(0)) return <td>Same</td>;
  const less = after < before;
  return <td className={row.neutral ? "" : less ? "better" : "worse"}>{text} {less ? "less" : "more"}</td>;
}

type Props = { pkg: string; initial: number[]; onClose: () => void };

export function Recordings({ pkg, initial, onClose }: Props) {
  const [all, setAll] = useState(() => loadRecordings().filter((r) => r.pkg === pkg));
  const [picked, setPicked] = useState(initial);
  const [confirming, setConfirming] = useState<number | null>(null);

  // Oldest first, so the change always reads as before → after.
  const shown = all.filter((r) => picked.includes(r.id)).sort((a, b) => a.id - b.id);
  const comparing = shown.length === 2;
  const summaries = shown.map(summarize);
  const seconds = Math.max(1, ...shown.map((r) => r.seconds));

  const toggle = (id: number) => {
    setConfirming(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)));
  };
  const remove = (id: number) => {
    if (confirming !== id) return setConfirming(id);
    deleteRecording(id);
    setAll(all.filter((r) => r.id !== id));
    setPicked(picked.filter((x) => x !== id));
    setConfirming(null);
  };

  return (
    <main className="detail">
      <header className="detail-head">
        <div>
          <h1>Recordings</h1>
          <p className="muted">{pkg}. Pick one to see it, or two to compare.</p>
        </div>
        <button className="action" onClick={onClose}>Back to live</button>
      </header>

      <section className="card records">
        {all.map((r) => (
          <div key={r.id} className="record">
            <label>
              <input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} />
              <span>{when(r.id)}</span>
              <span className="muted">{[r.version && `Version ${r.version}`, r.phone].filter(Boolean).join(", ")}</span>
              <span className="muted">{clock(r.seconds)}</span>
            </label>
            <button className="action delete" aria-label={`Delete recording from ${when(r.id)}`} onClick={() => remove(r.id)} onBlur={() => setConfirming(null)} onMouseLeave={() => setConfirming(null)}>
              {confirming === r.id ? "Delete for good?" : "Delete"}
            </button>
          </div>
        ))}
        {!all.length && <p className="muted">No recordings yet. Go back to live and press Record.</p>}
      </section>

      {shown.length > 0 && (
        <section className="card">
          <table>
            <thead>
              <tr>
                <th />
                {shown.map((r, i) => (
                  <th key={r.id}>
                    {comparing ? <><i className={`key ${i ? "" : "before"}`} />{i ? "After" : "Before"}</> : "Result"}
                    {comparing && <small>{when(r.id)}</small>}
                  </th>
                ))}
                {comparing && <th>Change</th>}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.key}>
                  <th>{row.label}</th>
                  {summaries.map((s, i) => <td key={shown[i].id}>{s[row.key] === undefined ? "–" : row.format(s[row.key]!)}</td>)}
                  {comparing && <Change row={row} before={summaries[0][row.key]} after={summaries[1][row.key]} />}
                </tr>
              ))}
            </tbody>
          </table>
          {comparing && shown[0].phone !== shown[1].phone && <p className="muted hint">These came from different phones, so the numbers aren't directly comparable.</p>}
          {comparing && seconds > 1.5 * Math.min(...shown.map((r) => r.seconds)) && <p className="muted hint">One recording is much longer than the other, so compare with care.</p>}
        </section>
      )}

      {shown.length > 0 &&
        PLOTS.map(({ label, key, color, max, format }) => {
          const lines: Point[][] = shown.map((r) => r[key]);
          const top = max(lines.flat().map(([, v]) => v));
          return (
            <section key={key} className="card">
              <span className="muted">{label}</span>
              <Plot label={`${label} over the recording`} lines={lines} seconds={seconds} max={top} maxLabel={format(top)} color={color} />
            </section>
          );
        })}
    </main>
  );
}
