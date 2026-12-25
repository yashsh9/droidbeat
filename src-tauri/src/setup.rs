use crate::adb;
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(windows)]
const DOWNLOAD: &str = "https://dl.google.com/android/repository/platform-tools-latest-windows.zip";
#[cfg(not(windows))]
const DOWNLOAD: &str = "https://dl.google.com/android/repository/platform-tools-latest-darwin.zip";

/// Downloads Google's platform tools into Droidbeat's own folder.
#[tauri::command(async)]
pub fn install_adb() -> Result<(), String> {
    let folder = adb::own_folder().ok_or("Droidbeat couldn't find its own folder.")?;
    install_into(folder)
}

fn install_into(folder: &Path) -> Result<(), String> {
    // Unpack to the side first, so a failed download never leaves half an adb behind.
    let staging = folder.join("adb-setup");
    let result = unpack(&staging, &folder.join("platform-tools"));
    let _ = fs::remove_dir_all(&staging);
    result
}

fn unpack(staging: &Path, target: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("Couldn't save the files. {e}");
    let _ = fs::remove_dir_all(staging);
    fs::create_dir_all(staging).map_err(failed)?;

    let zip = staging.join("platform-tools.zip");
    let download = ["--fail", "--silent", "--show-error", "--location"]
        .into_iter()
        .chain(["--proto", "=https", "--proto-redir", "=https"])
        .chain(["--connect-timeout", "20", "--max-time", "600", "--output"]);
    let ok = adb::command(system_tool("curl"))
        .args(download)
        .arg(&zip)
        .arg(DOWNLOAD)
        .status();
    if !ok.is_ok_and(|s| s.success()) {
        return Err("The download didn't finish. Check your internet connection.".into());
    }
    let ok = adb::command(system_tool("tar"))
        .arg("-xf")
        .arg(&zip)
        .arg("-C")
        .arg(staging)
        .status();
    if !ok.is_ok_and(|s| s.success()) {
        return Err("The download couldn't be opened.".into());
    }

    if target.exists() {
        fs::remove_dir_all(target).map_err(failed)?;
    }
    fs::rename(staging.join("platform-tools"), target).map_err(failed)
}

/// Both systems ship curl and a tar that opens zip files. Full paths avoid picking up a lookalike.
fn system_tool(name: &str) -> PathBuf {
    if cfg!(windows) {
        let root = std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into());
        PathBuf::from(root)
            .join("System32")
            .join(format!("{name}.exe"))
    } else {
        Path::new("/usr/bin").join(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Downloads the real files: cargo test installs_adb -- --ignored
    #[test]
    #[ignore]
    fn installs_adb() {
        let folder = std::env::temp_dir().join(format!("droidbeat setup {}", std::process::id()));
        install_into(&folder).unwrap();
        install_into(&folder).unwrap(); // Installing again replaces the first copy.
        let out = adb::command(adb::in_sdk(&folder))
            .arg("version")
            .output()
            .unwrap();
        let left: Vec<_> = fs::read_dir(&folder).unwrap().flatten().collect();
        fs::remove_dir_all(&folder).unwrap();
        assert!(String::from_utf8_lossy(&out.stdout).contains("Android Debug Bridge"));
        assert_eq!(left.len(), 1);
    }
}
