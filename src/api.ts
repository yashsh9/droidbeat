import { invoke } from "@tauri-apps/api/core";

export type Device = { serial: string; state: string; model: string; emulator: boolean };
export type AppInfo = { package: string; system: boolean };
export type AppUsage = { cpu: number; gpuMemory: number | null; processes: number; onScreen: boolean };
export type Sample = {
  at: number;
  cpu: number | null;
  memoryUsed: number;
  memoryTotal: number;
  gpu: number | null;
  gpuMemory: number | null;
  running: Record<string, AppUsage>;
};
export type AppMemory = {
  total: number;
  java: number;
  native: number;
  graphics: number;
  code: number;
  other: number;
};
/** Running totals since the app started. `times` pairs a frame time in ms with its number of frames. */
export type Frames = { pid: number; drawn: number; late: number; times: [number, number][] };

export const getDevices = () => invoke<Device[]>("devices");
export const getAndroidVersion = (serial: string) => invoke<string>("android_version", { serial });
export const getApps = (serial: string) => invoke<AppInfo[]>("apps", { serial });
export const getSample = (serial: string) => 
  invoke<Omit<Sample, "at">>("sample", { serial }).then((s) => ({ ...s, at: Date.now() }));
export const getAppMemory = (serial: string, pkg: string) =>
  invoke<AppMemory | null>("app_memory", { serial, package: pkg });
export const getAppFrames = (serial: string, pkg: string) =>
  invoke<Frames | null>("app_frames", { serial, package: pkg });
export const getAppVersion = (serial: string, pkg: string) =>
  invoke<string>("app_version", { serial, package: pkg });
export const installAdb = () => invoke<void>("install_adb");
