use crate::{adb, parse};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;

const SPLIT: &str = "@@droidbeat@@";
const MAX_NAME: usize = 255;

struct Snapshot {
    cpu: parse::CpuTicks,
    processes: HashMap<(u32, u64), u64>,
}

/// The last reading per phone. CPU use is the difference between two readings.
#[derive(Default)]
pub struct Monitor(Mutex<HashMap<String, Snapshot>>);

#[derive(Serialize)]
pub struct App {
    package: String,
    system: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsage {
    cpu: f64,
    gpu_memory: Option<u64>,
    processes: u32,
    on_screen: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    cpu: Option<f64>,
    memory_used: u64,
    memory_total: u64,
    gpu: Option<f64>,
    gpu_memory: Option<u64>,
    running: HashMap<String, AppUsage>,
}

#[tauri::command(async)]
pub fn devices() -> Result<Vec<parse::Device>, String> {
    adb::run(&["devices", "-l"]).map(|out| parse::devices(&out))
}

#[tauri::command(async)]
pub fn android_version(serial: String) -> Result<String, String> {
    adb::shell(&serial, "getprop ro.build.version.release").map(|v| v.trim().to_string())
}

#[tauri::command(async)]
pub fn apps(serial: String) -> Result<Vec<App>, String> {
    let list = |flag: &str| {
        adb::shell(&serial, &format!("pm list packages {flag}")).map(|out| parse::packages(&out))
    };
    let mut apps: Vec<App> = Vec::new();
    for (flag, system) in [("-3", false), ("-s", true)] {
        apps.extend(
            list(flag)?
                .into_iter()
                .map(|package| App { package, system }),
        );
    }
    apps.sort_by(|a, b| a.package.cmp(&b.package));
    Ok(apps)
}

#[tauri::command(async)]
pub fn sample(serial: String, monitor: tauri::State<Monitor>) -> Result<Sample, String> {
    take_sample(&serial, &monitor)
}

fn take_sample(serial: &str, monitor: &Monitor) -> Result<Sample, String> {
    let script = [
        "head -1 /proc/stat",
        "cat /proc/meminfo",
        "ps -A -o PID,NAME",
        "cat /proc/[0-9]*/stat 2>/dev/null",
        "dumpsys -t 3 gpu --gpumem 2>/dev/null",
        "cat /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage /sys/class/misc/mali0/device/utilization /sys/kernel/gpu/gpu_busy 2>/dev/null",
        "cat /sys/class/kgsl/kgsl-3d0/gpubusy 2>/dev/null",
        // With the screen off, Android still lists the last app as resumed.
        "dumpsys power 2>/dev/null | grep -q mWakefulness=Awake && dumpsys -t 3 activity activities 2>/dev/null | grep ResumedActivity",
        "true",
    ]
    .join(&format!("; echo; echo {SPLIT}; "));
    let out = adb::shell(serial, &script)?;
    let parts: Vec<&str> = out.split(SPLIT).collect();
    let [
        stat,
        meminfo,
        names,
        ticks,
        gpumem,
        busy,
        counters,
        activities,
        _,
    ] = parts[..]
    else {
        return Err("The phone sent an incomplete reading.".into());
    };

    let cpu = parse::cpu_ticks(stat).ok_or("The phone didn't share its CPU stats.")?;
    let (memory_used, memory_total) =
        parse::phone_memory(meminfo).ok_or("The phone didn't share its memory stats.")?;
    let now = Snapshot {
        cpu,
        processes: parse::process_ticks(ticks),
    };
    let gpu = parse::gpu_memory(gpumem);

    let mut previous = monitor.0.lock().unwrap();
    let before = previous.get(serial);
    let elapsed = before.map_or(0, |b| now.cpu.total.saturating_sub(b.cpu.total));
    let percent = |ticks: u64| (ticks as f64 / elapsed.max(1) as f64 * 100.0).min(100.0);

    let mut cpu_by_pid: HashMap<u32, f64> = HashMap::new();
    if let Some(before) = before.filter(|_| elapsed > 0) {
        for (key, ticks) in &now.processes {
            if let Some(old) = before.processes.get(key) {
                cpu_by_pid.insert(key.0, percent(ticks.saturating_sub(*old)));
            }
        }
    }

    let on_screen = parse::on_screen(activities);
    let mut running: HashMap<String, AppUsage> = HashMap::new();
    for (pid, name) in parse::process_names(names) {
        let package = name.split(':').next().unwrap_or_default();
        if !is_package(package) {
            continue;
        }
        let app = running.entry(package.to_string()).or_default();
        app.processes += 1;
        app.on_screen = on_screen.contains(package);
        app.cpu += cpu_by_pid.get(&pid).unwrap_or(&0.0);
        if let Some(bytes) = gpu.by_pid.get(&pid) {
            *app.gpu_memory.get_or_insert(0) += bytes;
        }
    }

    let phone_cpu = before.filter(|_| elapsed > 0).map(|b| {
        let idle = now.cpu.idle.saturating_sub(b.cpu.idle).min(elapsed);
        percent(elapsed - idle)
    });
    previous.insert(serial.to_string(), now);

    Ok(Sample {
        cpu: phone_cpu,
        memory_used,
        memory_total,
        gpu: parse::gpu_busy(busy).or_else(|| parse::gpu_busy_from_counters(counters)),
        gpu_memory: gpu.total,
        running,
    })
}

#[tauri::command(async)]
pub fn app_memory(serial: String, package: String) -> Result<Option<parse::AppMemory>, String> {
    // The name goes into a shell command on the phone, so only allow real package names.
    if !is_package(&package) {
        return Err("That isn't a valid package name.".into());
    }
    let out = adb::shell(
        &serial,
        &format!("dumpsys -t 8 meminfo --package {package}"),
    )?;
    Ok(parse::app_memory(&out, &package))
}

#[tauri::command(async)]
pub fn app_frames(serial: String, package: String) -> Result<Option<parse::Frames>, String> {
    if !is_package(&package) {
        return Err("That isn't a valid package name.".into());
    }
    adb::shell(&serial, &format!("dumpsys -t 3 gfxinfo {package}")).map(|out| parse::frames(&out))
}

#[tauri::command(async)]
pub fn app_version(serial: String, package: String) -> Result<String, String> {
    if !is_package(&package) {
        return Err("That isn't a valid package name.".into());
    }
    let out = adb::shell(&serial, &format!("dumpsys -t 3 package {package}"))?;
    Ok(parse::app_version(&out).unwrap_or_default())
}

fn is_package(name: &str) -> bool {
    name.len() <= MAX_NAME
        && name.contains('.')
        && name.starts_with(|c: char| c.is_ascii_alphabetic())
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_shell_text_as_package() {
        assert!(is_package("com.example.app_2"));
        for bad in ["com.a; reboot", "com.a$(id)", "-a.b", "init", ""] {
            assert!(!is_package(bad), "{bad}");
        }
    }

    /// Needs a connected phone: cargo test live -- --ignored --nocapture
    #[test]
    #[ignore]
    fn live() {
        let serial = devices().unwrap().remove(0).serial;
        let monitor = Monitor::default();
        assert!(take_sample(&serial, &monitor).unwrap().cpu.is_none());
        std::thread::sleep(std::time::Duration::from_secs(1));
        let start = std::time::Instant::now();
        let s = take_sample(&serial, &monitor).unwrap();
        eprintln!("sample took {:?}", start.elapsed());
        let start = std::time::Instant::now();
        let mem = app_memory(serial.clone(), "com.android.systemui".into()).unwrap();
        eprintln!("app memory took {:?}", start.elapsed());
        let start = std::time::Instant::now();
        let frames = app_frames(serial.clone(), "com.android.systemui".into()).unwrap();
        eprintln!("app frames took {:?}", start.elapsed());
        eprintln!(
            "version {}",
            app_version(serial.clone(), "com.android.systemui".into()).unwrap()
        );
        assert!(s.cpu.is_some() && mem.is_some() && frames.is_some());
        println!(
            "{}",
            serde_json::json!({
                "devices": devices().unwrap(), "version": android_version(serial.clone()).unwrap(),
                "apps": apps(serial).unwrap(), "sample": s, "memory": mem, "frames": frames,
            })
        );
    }
}
