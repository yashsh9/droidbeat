use serde::Serialize;
use std::collections::{HashMap, HashSet};

#[derive(Debug, Serialize, PartialEq)]
pub struct Device {
    pub serial: String,
    pub state: String,
    pub model: String,
    pub emulator: bool,
}

pub fn devices(out: &str) -> Vec<Device> {
    out.lines()
        .filter(|l| !l.starts_with('*') && !l.starts_with("List of devices"))
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let serial = words.next()?.to_string();
            let state = words.next()?.to_string();
            let model = words
                .find_map(|w| w.strip_prefix("model:"))
                .map_or_else(|| serial.clone(), |m| m.replace('_', " "));
            let emulator = serial.starts_with("emulator-");
            Some(Device {
                emulator,
                serial,
                state,
                model,
            })
        })
        .collect()
}

pub fn packages(out: &str) -> Vec<String> {
    out.lines()
        .filter_map(|l| l.trim().strip_prefix("package:"))
        .map(str::to_string)
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CpuTicks {
    pub total: u64,
    pub idle: u64,
}

pub fn cpu_ticks(out: &str) -> Option<CpuTicks> {
    // user nice system idle iowait irq softirq steal; guest time is already counted in user
    let v: Vec<u64> = out
        .trim()
        .strip_prefix("cpu ")?
        .split_whitespace()
        .take(8)
        .filter_map(|n| n.parse().ok())
        .collect();
    (v.len() >= 5).then(|| CpuTicks {
        total: v.iter().sum(),
        idle: v[3] + v[4],
    })
}

/// Returns (used, total) in kB.
pub fn phone_memory(out: &str) -> Option<(u64, u64)> {
    let field = |key: &str| -> Option<u64> {
        let line = out.lines().find_map(|l| l.strip_prefix(key))?;
        line.split_whitespace().next()?.parse().ok()
    };
    let total = field("MemTotal:")?;
    Some((total.saturating_sub(field("MemAvailable:")?), total))
}

/// Packages with an activity the user can interact with. Split screen can have more than one.
pub fn on_screen(out: &str) -> HashSet<&str> {
    out.lines()
        .filter(|l| l.contains("ResumedActivity"))
        .filter_map(|l| l.split_whitespace().find_map(|w| w.split_once('/')))
        .map(|(package, _)| package)
        .collect()
}

pub fn process_names(out: &str) -> HashMap<u32, String> {
    out.lines()
        .filter_map(|l| {
            let (pid, name) = l.trim().split_once(char::is_whitespace)?;
            Some((pid.parse().ok()?, name.trim().to_string()))
        })
        .collect()
}

/// Maps (pid, start time) to CPU ticks. The start time tells a reused pid apart.
pub fn process_ticks(out: &str) -> HashMap<(u32, u64), u64> {
    out.lines()
        .filter_map(|l| {
            let pid = l.split_whitespace().next()?.parse().ok()?;
            // The process name is in brackets and may itself contain spaces or brackets.
            let rest: Vec<&str> = l.rsplit_once(')')?.1.split_whitespace().collect();
            let num = |i: usize| rest.get(i)?.parse::<u64>().ok();
            Some(((pid, num(19)?), num(11)? + num(12)?))
        })
        .collect()
}

#[derive(Debug, Default, PartialEq)]
pub struct GpuMemory {
    pub total: Option<u64>,
    pub by_pid: HashMap<u32, u64>,
}

/// Values are in bytes.
pub fn gpu_memory(out: &str) -> GpuMemory {
    let mut gpu = GpuMemory::default();
    for line in out.lines().map(str::trim) {
        if let Some(v) = line.strip_prefix("Global total:") {
            if let Ok(v) = v.trim().parse::<u64>() {
                *gpu.total.get_or_insert(0) += v;
            }
        } else if let Some((pid, v)) = line
            .strip_prefix("Proc ")
            .and_then(|l| l.split_once(" total:"))
            && let (Ok(pid), Ok(v)) = (pid.trim().parse(), v.trim().parse::<u64>())
        {
            *gpu.by_pid.entry(pid).or_default() += v;
        }
    }
    gpu
}

pub fn gpu_busy(out: &str) -> Option<f64> {
    let first = out
        .split(|c: char| c.is_whitespace() || c == '%')
        .find(|s| !s.is_empty())?;
    first.parse().ok().filter(|v| (0.0..=100.0).contains(v))
}

/// Adreno's raw counters: busy time, then total time. Both are 0 while the GPU sleeps.
pub fn gpu_busy_from_counters(out: &str) -> Option<f64> {
    let mut v = out.split_whitespace().map(|n| n.parse::<f64>().ok());
    let (busy, total) = (v.next()??, v.next()??);
    Some(if total > 0.0 {
        (busy / total * 100.0).min(100.0)
    } else {
        0.0
    })
}

/// Values are in kB.
#[derive(Debug, Default, Serialize, PartialEq)]
pub struct AppMemory {
    pub total: u64,
    pub java: u64,
    pub native: u64,
    pub graphics: u64,
    pub code: u64,
    pub other: u64,
}

pub fn belongs_to(process: &str, package: &str) -> bool {
    process
        .strip_prefix(package)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(':'))
}

/// Adds up every process of the package. None means it isn't running.
pub fn app_memory(out: &str, package: &str) -> Option<AppMemory> {
    let mut mem = AppMemory::default();
    let mut ours = false;
    let mut in_summary = false;
    for line in out.lines().map(str::trim) {
        if line.starts_with("** MEMINFO in pid") {
            let name = line.split_once('[').and_then(|(_, r)| r.split_once(']'));
            ours = name.is_some_and(|(name, _)| belongs_to(name, package));
            in_summary = false;
        } else if line == "App Summary" {
            in_summary = true;
        } else if line == "Objects" {
            in_summary = false;
        } else if ours && in_summary {
            let Some((key, rest)) = line.split_once(':') else {
                continue;
            };
            let Some(kb) = rest
                .split_whitespace()
                .next()
                .and_then(|v| v.parse::<u64>().ok())
            else {
                continue;
            };
            match key {
                "Java Heap" => mem.java += kb,
                "Native Heap" => mem.native += kb,
                "Graphics" => mem.graphics += kb,
                "Code" => mem.code += kb,
                "TOTAL" | "TOTAL PSS" => mem.total += kb,
                _ => {}
            }
        }
    }
    let named = mem.java + mem.native + mem.graphics + mem.code;
    mem.other = mem.total.saturating_sub(named);
    (mem.total > 0).then_some(mem)
}

/// Running totals since the app's process started.
#[derive(Debug, Default, Serialize, PartialEq)]
pub struct Frames {
    pub pid: u32,
    pub drawn: u64,
    pub late: u64,
    /// (frame time in ms, number of frames)
    pub times: Vec<(u32, u64)>,
}

/// Totals for the whole process come first; the same lines then repeat for each window.
pub fn frames(out: &str) -> Option<Frames> {
    let field = |key: &str| out.lines().find_map(|l| l.trim().strip_prefix(key));
    let count = |key: &str| field(key)?.split_whitespace().next()?.parse().ok();
    Some(Frames {
        pid: count("** Graphics info for pid")? as u32,
        drawn: count("Total frames rendered:")?,
        late: count("Janky frames:")?,
        times: field("HISTOGRAM:")
            .unwrap_or_default()
            .split_whitespace()
            .filter_map(|bucket| {
                let (ms, n) = bucket.split_once("ms=")?;
                Some((ms.parse().ok()?, n.parse().ok()?))
            })
            .collect(),
    })
}

/// "name (code)". An updated system app lists its factory version after the installed one.
pub fn app_version(out: &str) -> Option<String> {
    let field = |key: &str| out.lines().find_map(|l| l.trim().strip_prefix(key));
    let code = field("versionCode=")?.split_whitespace().next()?;
    Some(format!("{} ({code})", field("versionName=")?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_devices_in_every_state() {
        let out = "* daemon started successfully\nList of devices attached\n\
            R5CT  device usb:1-1 product:x model:Pixel_8 device:shiba\nABC unauthorized usb:1-2\n\n";
        let d = devices(out);
        assert_eq!(d.len(), 2);
        assert_eq!((d[0].model.as_str(), d[0].emulator), ("Pixel 8", false));
        assert!(devices("emulator-5554 device model:x")[0].emulator);
        assert_eq!(
            (d[1].state.as_str(), d[1].model.as_str()),
            ("unauthorized", "ABC")
        );
    }

    #[test]
    fn finds_apps_on_screen() {
        let out = "  topResumedActivity=ActivityRecord{1a2 u0 com.a/.Main t12}\n\
            ResumedActivity: ActivityRecord{3b4 u0 com.b/com.b.Home t9}\n mResumedActivity: null\n";
        assert_eq!(on_screen(out), HashSet::from(["com.a", "com.b"]));
    }

    #[test]
    fn cpu_ignores_guest_time() {
        let t = cpu_ticks("cpu  10 0 20 60 5 3 2 0 99 99\n").unwrap();
        assert_eq!(
            t,
            CpuTicks {
                total: 100,
                idle: 65
            }
        );
    }

    #[test]
    fn process_ticks_survive_odd_names() {
        let line = "1059 (a b) c) S 569 569 0 0 -1 4194624 179992 0 9193 0 1187 2069 0 0 20 0 92 0 857 16314531840";
        assert_eq!(process_ticks(line)[&(1059, 857)], 3256);
    }

    #[test]
    fn phone_memory_uses_available() {
        let out = "MemTotal: 4000 kB\nMemFree: 100 kB\nMemAvailable: 1000 kB\n";
        assert_eq!(phone_memory(out), Some((3000, 4000)));
    }

    #[test]
    fn gpu_values_can_be_missing() {
        assert_eq!(
            gpu_memory("GPU memory total usage map is empty").total,
            None
        );
        let g = gpu_memory("Memory snapshot for GPU 0:\nGlobal total: 900\nProc 12 total: 300\n");
        assert_eq!((g.total, g.by_pid[&12]), (Some(900), 300));
        assert_eq!(gpu_busy(""), None);
        assert_eq!(gpu_busy("37 %\n"), Some(37.0));
        assert_eq!(gpu_busy_from_counters(" 250 1000\n"), Some(25.0));
        assert_eq!(gpu_busy_from_counters("0 0"), Some(0.0));
        assert_eq!(gpu_busy_from_counters("\n"), None);
    }

    #[test]
    fn app_version_is_the_installed_one() {
        let out = "  versionCode=434 minSdk=24 targetSdk=36\n  versionName=4.3.4 beta\n\
            Hidden system packages:\n  versionCode=1 minSdk=24\n  versionName=1.0\n";
        assert_eq!(app_version(out).as_deref(), Some("4.3.4 beta (434)"));
        assert_eq!(app_version("Unable to find package: a.b"), None);
    }

    #[test]
    fn frames_use_the_whole_process_totals() {
        let out = "** Graphics info for pid 42 [com.a] **\n\nTotal frames rendered: 90\n\
            Janky frames: 9 (10.00%)\nJanky frames (legacy): 50 (55.55%)\n\
            HISTOGRAM: 5ms=80 48ms=10\nGPU HISTOGRAM: 1ms=90\n\
            Window: com.a/.Main\nTotal frames rendered: 7\nJanky frames: 1 (14.29%)\n";
        let expected = Frames {
            pid: 42,
            drawn: 90,
            late: 9,
            times: vec![(5, 80), (48, 10)],
        };
        assert_eq!(frames(out), Some(expected));
        assert_eq!(frames("No process found for: com.a"), None);
    }

    #[test]
    fn app_memory_adds_its_own_processes_only() {
        let block = |name: &str| {
            format!(
                "** MEMINFO in pid 1 [{name}] **\n TOTAL 999 1 1\n App Summary\n Java Heap: 10 12\n \
                 Native Heap: 20 22\n Code: 5 9\n Stack: 1 1\n Graphics: 4 4\n System: 10\n \
                 TOTAL PSS: 50 TOTAL RSS: 80\n Objects\n Views: 7\n"
            )
        };
        let out = [block("com.a"), block("com.a:push"), block("com.ab")].concat();
        let m = app_memory(&out, "com.a").unwrap();
        assert_eq!((m.total, m.java, m.graphics, m.other), (100, 20, 8, 22));
        assert_eq!(app_memory("No process found for: com.a", "com.a"), None);
    }
}
