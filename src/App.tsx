import { useEffect, useState } from "react";
import { getAndroidVersion, getApps, getDevices, getSample, installAdb, type AppInfo, type Device, type Sample } from "./api";
import { AppDetail } from "./AppDetail";
import { bytesToMb, gb, percent } from "./format";
import { Logo } from "./Logo";
import { Ticker } from "./Ticker";
import { usePoll } from "./usePoll";
import "./App.css";

const SLOTS = 60;

export default function App() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [picked, setPicked] = useState("");
  const [error, setError] = useState("");

  usePoll(
    "devices",
    2000,
    getDevices,
    (list) => {
      setError("");
      setDevices(list);
    },
    setError,
  );

  const ready = devices?.filter((d) => d.state === "device") ?? [];
  const device = ready.find((d) => d.serial === picked) ?? ready[0];

  if (error === "adb-missing")
    return <Setup />;
  if (error) return <Notice title="Couldn't talk to adb" body={error} />;
  if (!devices) return <Notice waiting title="Looking for phones…" />;
  if (!device) {
    if (devices.some((d) => d.state === "unauthorized"))
      return <Notice waiting title="Allow this computer on your phone" body="Unlock your phone and tap Allow on the USB debugging message." />;
    if (devices.length) return <Notice title="Your phone isn't responding" body="Unplug it, then plug it back in." />;
    return <Notice waiting title="Connect an Android phone" body="Turn on USB debugging in Developer options, then plug in with a USB cable that carries data." />;
  }
  return <Dashboard key={device.serial} device={device} devices={ready} onPick={setPicked} />;
}

function Notice({ title, body, waiting }: { title: string; body?: string; waiting?: boolean }) {
  return (
    <div className="notice">
      {waiting && (
        <div className="beacon">
          <i className="ring" />
          <i className="ring late" />
          <Logo />
        </div>
      )}
      <h1>{title}</h1>
      {body && <p className="muted">{body}</p>}
    </div>
  );
}

function Setup() {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const start = () => {
    setState("busy");
    setError("");
    installAdb().then(
      () => setState("done"),
      (e) => {
        setState("idle");
        setError(String(e));
      },
    );
  };
  if (state !== "idle") return <Notice waiting title="Setting up…" body="Downloading adb from Google. This can take a minute." />;
  return (
    <div className="notice">
      <h1>One quick step</h1>
      <p className="muted">Droidbeat talks to your phone through adb, a free tool from Google that isn't on this computer yet.</p>
      <button className="action primary" onClick={start}>{error ? "Try again" : "Set up"}</button>
      {error && <p className="error">{error}</p>}
      <p className="muted small">This downloads about 16 MB from Google. By continuing you accept the Android SDK terms at developer.android.com/studio/terms.</p>
    </div>
  );
}

type DashboardProps = { device: Device; devices: Device[]; onPick: (serial: string) => void };

function Dashboard({ device, devices, onPick }: DashboardProps) {
  const { serial } = device;
  const [version, setVersion] = useState("");
  const [apps, setApps] = useState<AppInfo[]>([]);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [selected, setSelected] = useState("");
  const [recording, setRecording] = useState(false);
  const [query, setQuery] = useState("");
  const [showSystem, setShowSystem] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getAndroidVersion(serial).then(setVersion, () => {});
  }, [serial]);
  usePoll("apps", 15000, () => getApps(serial), setApps, setError);
  usePoll(
    "sample",
    1000,
    () => getSample(serial),
    (sample) => {
      setError("");
      setSamples((s) => [...s, sample].slice(-SLOTS));
    },
    setError,
  );

  const now = samples.at(-1);
  const needle = query.trim().toLowerCase();
  const visible = apps.filter(
    (a) => (showSystem || !a.system) && a.package.toLowerCase().includes(needle),
  );
  const groups: Record<string, AppInfo[]> = { "On screen": [], "In background": [], "Not running": [] };
  for (const app of visible) {
    const usage = now?.running[app.package];
    groups[usage ? (usage.onScreen ? "On screen" : "In background") : "Not running"].push(app);
  }

  return (
    <div className="layout">
      <header className="top">
        <div className="phone">
          {devices.length > 1 ? (
            <select aria-label="Phone" disabled={recording} value={serial} onChange={(e) => onPick(e.target.value)}>
              {devices.map((d) => (
                <option key={d.serial} value={d.serial}>{d.model}{d.emulator && " (Emulator)"}</option>
              ))}
            </select>
          ) : (
            <b>{device.model}</b>
          )}
          <span className="muted">
            {device.emulator && <span className="tag">Emulator</span>}
            {version && `Android ${version}`}
          </span>
        </div>
        <Stat label="Phone CPU" value={now?.cpu} format={percent} waiting={samples.length < 2} />
        <Stat label="Phone memory" value={now?.memoryUsed} format={gb} suffix={now && ` of ${gb(now.memoryTotal)} GB`} waiting={!now} />
        <Stat label="GPU use" value={now?.gpu} format={percent} waiting={!now} />
        <Stat label="GPU memory" value={now?.gpuMemory} format={bytesToMb} waiting={!now} />
      </header>

      <nav>
        <input type="search" placeholder="Search apps" aria-label="Search apps" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="toggle">
          <input type="checkbox" checked={showSystem} onChange={(e) => setShowSystem(e.target.checked)} /> Show system apps
        </label>
        <div className="list">
          {now &&
            Object.entries(groups).map(
              ([title, members]) =>
                members.length > 0 && (
                  <section key={title}>
                    <h2>{title}</h2>
                    {members.map(({ package: pkg }, i) => {
                      const usage = now.running[pkg];
                      return (
                        <button key={pkg} className="app" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }} aria-pressed={pkg === selected} disabled={recording && pkg !== selected} title={recording ? "Stop recording to switch apps" : pkg} onClick={() => setSelected(pkg)}>
                          <i className={`dot ${usage ? (usage.onScreen ? "on" : "background") : ""}`} />
                          <span className="name">{pkg}</span>
                          {usage && <span className="muted"><Ticker value={usage.cpu} format={percent} /></span>}
                        </button>
                      );
                    })}
                  </section>
                ),
            )}
          {(!visible.length || !now) && <p className="muted empty">{apps.length && now ? "No apps match." : "Loading apps…"}</p>}
        </div>
      </nav>

      {selected ? (
        <AppDetail key={selected} serial={serial} phone={device.model} pkg={selected} samples={samples} slots={SLOTS} onRecording={setRecording} />
      ) : (
        <Notice title="Choose an app" body="Its live CPU and memory will show here." />
      )}
      {error && <p className="error banner">Lost the last reading. {error}</p>}
    </div>
  );
}

type StatProps = {
  label: string;
  value: number | null | undefined;
  format: (value: number) => string;
  suffix?: string;
  waiting: boolean;
};

function Stat({ label, value, format, suffix, waiting }: StatProps) {
  return (
    <div className="stat">
      <span className="muted">{label}</span>
      {value == null ? (
        <strong className="unavailable">{waiting ? "Reading…" : "Not available"}</strong>
      ) : (
        <strong>
          <Ticker value={value} format={format} />
          {suffix}
        </strong>
      )}
    </div>
  );
}
