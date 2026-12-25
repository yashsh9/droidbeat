import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getAppMemory, getAppVersion, type AppMemory, type Sample } from "./api";
import { Chart } from "./Chart";
import { bytesToMb, clock, cpuMax, memoryMax, mb, percent } from "./format";
import { Recordings } from "./Recordings";
import { addFrames, loadRecordings, saveRecording, startRecording, type FrameCounts, type Point, type Recording } from "./recording";
import { Smoothness } from "./Smoothness";
import { Ticker } from "./Ticker";
import { usePoll } from "./usePoll";

const PARTS = [
  ["java", "Java", "var(--java)"],
  ["native", "Native", "var(--native)"],
  ["graphics", "Graphics", "var(--graphics)"],
  ["code", "Code", "var(--code)"],
  ["other", "Other", "var(--other)"],
] as const;

const MEMORY_SLOTS = 60;
const AVERAGE_SECONDS = 20;

type Props = {
  serial: string;
  phone: string;
  pkg: string;
  samples: Sample[];
  slots: number;
  onRecording: (recording: boolean) => void;
};

export function AppDetail({ serial, phone, pkg, samples, slots, onRecording }: Props) {
  const [history, setHistory] = useState<(AppMemory & { at: number })[]>([]);
  const [error, setError] = useState("");
  const recording = useRef<Recording>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [opened, setOpened] = useState<number[] | null>(null);
  const [recordError, setRecordError] = useState("");

  const at = (r: Recording, time: number, value: number): Point => [
    Math.round((time - r.id) / 100) / 10,
    Math.round(value * 100) / 100,
  ];
  const start = () => {
    const r = startRecording(pkg, phone);
    recording.current = r;
    getAppVersion(serial, pkg).then((v) => { r.version = v; }, () => {});
    setRecordError("");
    setStartedAt(r.id);
    onRecording(true);
  };
  /** Saves what was captured. Returns its id, or null if there was nothing to save. */
  const finish = () => {
    const r = recording.current;
    recording.current = null;
    if (!r?.cpu.length) return null;
    r.seconds = (Date.now() - r.id) / 1000;
    saveRecording(r);
    return r.id;
  };
  const stop = () => {
    setStartedAt(null);
    onRecording(false);
    try {
      const id = finish();
      if (id) setOpened([id]);
      else setRecordError("Nothing was recorded, because the app wasn't running.");
    } catch (e) {
      setRecordError(`Couldn't save the recording. ${e}`);
    }
  };

  // Unplugging the phone closes this page, so keep what was captured until then.
  useEffect(() => () => {
    if (!recording.current) return;
    finish();
    onRecording(false);
  }, []);

  const latest = samples.at(-1);
  const recordCpu = useEffectEvent(() => {
    const r = recording.current;
    if (!r || !latest || latest.cpu === null || latest.at < r.id) return;
    r.phoneCpu.push(at(r, latest.at, latest.cpu));
    if (usage) r.cpu.push(at(r, latest.at, usage.cpu));
  });
  useEffect(() => recordCpu(), [latest?.at]);

  const usage = samples.at(-1)?.running[pkg];
  usePoll(
    usage ? pkg : null,
    2000,
    () => getAppMemory(serial, pkg),
    (memory) => {
      setError("");
      if (!memory) return;
      const now = Date.now();
      setHistory((h) => [...h, { ...memory, at: now }].slice(-MEMORY_SLOTS));
      const r = recording.current;
      r?.memory.push(at(r, now, memory.total));
    },
    setError,
  );

  const cpu = samples.filter((s) => s.cpu !== null).map((s) => s.running[pkg]?.cpu ?? 0);
  const memory = usage ? history.at(-1) : undefined;
  const totals = history.map((m) => m.total);
  const recent = memory ? history.filter((m) => memory.at - m.at <= AVERAGE_SECONDS * 1000) : [];
  const average = recent.reduce((sum, m) => sum + m.total, 0) / recent.length;
  const peakCpu = cpuMax(cpu);
  const peakMemory = memoryMax(totals);

  const recordFrames = (from: number, to: number, counts: FrameCounts) => {
    const r = recording.current;
    if (!r || from < r.id) return;
    r.late.push(at(r, to, (counts.late * 1000) / (to - from)));
    r.frames = addFrames(r.frames, counts);
  };

  if (opened) return <Recordings pkg={pkg} initial={opened} onClose={() => setOpened(null)} />;

  return (
    <main className="detail">
      <header className="detail-head">
        <div>
          <h1>{pkg}</h1>
          <p className="muted">
            {usage
              ? `${usage.onScreen ? "On screen" : "In background"}, ${usage.processes} ${usage.processes === 1 ? "process" : "processes"}`
              : "Not running. Open it on your phone to see live numbers."}
          </p>
        </div>
        <div className="actions">
          {!startedAt && loadRecordings().some((r) => r.pkg === pkg) && <button className="action" onClick={() => setOpened([])}>Saved recordings</button>}
          <button className="action record-button" aria-pressed={!!startedAt} onClick={startedAt ? stop : start}>
            <i />{startedAt ? <>Stop <Elapsed since={startedAt} /></> : "Record"}
          </button>
        </div>
      </header>
      {recordError && <p className="error">{recordError}</p>}

      <section className="card">
        <div className="card-head">
          <span className="muted">CPU, share of the whole phone</span>
          <strong>{usage && cpu.length ? <Ticker value={cpu.at(-1)!} format={percent} /> : "–"}</strong>
        </div>
        <Chart label="App CPU over time" values={cpu} tick={samples.at(-1)?.at ?? 0} pace={1100} slots={slots} max={peakCpu} maxLabel={`${peakCpu}%`} color="var(--cpu)" />
      </section>

      <section className="card">
        <div className="card-head">
          <span className="muted">Memory</span>
          <div className="readings">
            {memory && (
              <span className="muted">
                {AVERAGE_SECONDS} s average <b><Ticker value={average} format={mb} /></b>
              </span>
            )}
            <strong>{memory ? <Ticker value={memory.total} format={mb} /> : usage ? "Reading…" : "–"}</strong>
          </div>
        </div>
        <Chart label="App memory over time" values={totals} tick={history.at(-1)?.at ?? 0} pace={2300} slots={MEMORY_SLOTS} max={peakMemory} maxLabel={mb(peakMemory)} color="var(--memory)" />
        {memory && (
          <>
            <div className="bar">
              {PARTS.map(([key, , color]) => (
                <span key={key} style={{ width: `${(memory[key] / memory.total) * 100}%`, background: color }} />
              ))}
            </div>
            <ul className="legend">
              {PARTS.map(([key, name, color]) => (
                <li key={key}>
                  <i style={{ background: color }} />
                  {name} <b><Ticker value={memory[key]} format={mb} /></b>
                </li>
              ))}
              {usage?.gpuMemory != null && (
                <li className="apart" title="Measured separately, so it can overlap with Graphics">
                  GPU memory <b><Ticker value={usage.gpuMemory} format={bytesToMb} /></b>
                </li>
              )}
            </ul>
          </>
        )}
        {error && <p className="error">Couldn't read this app's memory. {error}</p>}
      </section>

      <Smoothness serial={serial} pkg={pkg} onScreen={usage?.onScreen ?? false} onFrames={recordFrames} />
    </main>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return <span className="elapsed">{clock((now - since) / 1000)}</span>;
}
