export const mb = (kb: number) => `${(Math.round(kb / 1024) || 0).toLocaleString()} MB`;
export const bytesToMb = (bytes: number) => mb(bytes / 1024);
export const gb = (kb: number) => (kb / 1024 / 1024).toFixed(1);
export const percent = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
export const ms = (v: number) => `${Math.round(v)} ms`;
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const roundUp = (v: number, step: number) => Math.ceil(v / step) * step;
export const cpuMax = (values: number[]) =>
  Math.min(100, Math.max(10, roundUp(Math.max(0, ...values) * 1.1, 10)));
export const memoryMax = (kb: number[]) => roundUp(Math.max(1, ...kb) * 1.15, 50 * 1024);
