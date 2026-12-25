use std::env::consts::EXE_SUFFIX;
use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

/// Where Droidbeat keeps the copy of adb it downloads.
pub static OWN_FOLDER: OnceLock<PathBuf> = OnceLock::new();

pub fn own_folder() -> Option<&'static Path> {
    OWN_FOLDER.get().map(PathBuf::as_path)
}

pub fn in_sdk(root: &Path) -> PathBuf {
    root.join("platform-tools").join(format!("adb{EXE_SUFFIX}"))
}

pub fn command(program: impl AsRef<OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Without this, a console window flashes up on every reading.
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Apps opened from Finder don't inherit the shell's PATH, so check the usual SDK locations first.
fn adb_path() -> PathBuf {
    let mut candidates = Vec::new();
    for var in ["ANDROID_HOME", "ANDROID_SDK_ROOT"] {
        if let Some(root) = std::env::var_os(var) {
            candidates.push(in_sdk(Path::new(&root)));
        }
    }
    if let Some(home) = std::env::home_dir() {
        candidates.push(in_sdk(&home.join("Library/Android/sdk")));
        candidates.push(in_sdk(&home.join("Android/Sdk")));
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(in_sdk(&Path::new(&local).join("Android/Sdk")));
    }
    candidates.push("/opt/homebrew/bin/adb".into());
    candidates.push("/usr/local/bin/adb".into());
    candidates.extend(own_folder().map(in_sdk));
    candidates
        .into_iter()
        .find(|p| p.is_file())
        .unwrap_or_else(|| "adb".into())
}

pub fn run(args: &[&str]) -> Result<String, String> {
    let out = command(adb_path()).args(args).output().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "adb-missing".to_string()
        } else {
            format!("Couldn't run adb: {e}")
        }
    })?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn shell(serial: &str, script: &str) -> Result<String, String> {
    run(&["-s", serial, "shell", script])
}
