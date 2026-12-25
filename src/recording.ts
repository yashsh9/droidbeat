import type { Frames } from "./api";

/** [seconds since the recording started, value] */
export type Point = [number, number];

export type FrameCounts = Omit<Frames, "pid">;

export type Recording = {
  /** When it started, in ms. */
  id: number;
  pkg: string;
  phone: string;
  version: string;
  seconds: number;
  cpu: Point[];
  memory: Point[];
  /** Late frames per second. */
  late: Point[];
  phoneCpu: Point[];
  frames: FrameCounts;
};

const KEY = "recordings";

export const loadRecordings = (): Recording[] => JSON.parse(localStorage.getItem(KEY) ?? "[]");
const store = (list: Recording[]) => localStorage.setItem(KEY, JSON.stringify(list));
export const saveRecording = (r: Recording) => store([r, ...loadRecordings()]);
export const deleteRecording = (id: number) => store(loadRecordings().filter((r) => r.id !== id));

export const startRecording = (pkg: string, phone: string): Recording => ({
  id: Date.now(),
  pkg,
  phone,
  version: "",
  seconds: 0,
  cpu: [],
  memory: [],
  late: [],
  phoneCpu: [],
  frames: { drawn: 0, late: 0, times: [] },
});

/** Frames drawn between two running totals. */
export function framesBetween(from: Frames, to: Frames): FrameCounts {
  const before = new Map(from.times);
  return {
    drawn: to.drawn - from.drawn,
    late: to.late - from.late,
    times: to.times.map(([ms, n]) => [ms, n - (before.get(ms) ?? 0)]),
  };
}

export function addFrames(a: FrameCounts, b: FrameCounts): FrameCounts {
  const times = new Map(a.times);
  for (const [ms, n] of b.times) if (n) times.set(ms, (times.get(ms) ?? 0) + n);
  return { drawn: a.drawn + b.drawn, late: a.late + b.late, times: [...times].sort(([x], [y]) => x - y) };
}

/** The time that 95% of the frames stayed within. */
export function slowFrameTime({ times }: FrameCounts) {
  const target = times.reduce((sum, [, n]) => sum + n, 0) * 0.95;
  let seen = 0;
  return target ? times.find(([, n]) => (seen += n) >= target)?.[0] : undefined;
}

const values = (points: Point[]) => points.map(([, v]) => v);
const average = (points: Point[]) => (points.length ? values(points).reduce((a, b) => a + b, 0) / points.length : undefined);
const peak = (points: Point[]) => (points.length ? Math.max(...values(points)) : undefined);

export function summarize({ cpu, memory, phoneCpu, frames }: Recording) {
  return {
    cpuAverage: average(cpu),
    cpuPeak: peak(cpu),
    memoryAverage: average(memory),
    memoryPeak: peak(memory),
    memoryGrowth: memory.length > 1 ? memory.at(-1)![1] - memory[0][1] : undefined,
    late: frames.drawn ? (frames.late / frames.drawn) * 100 : undefined,
    slow: slowFrameTime(frames),
    phoneCpu: average(phoneCpu),
  };
}
