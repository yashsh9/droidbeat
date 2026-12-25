mod adb;
mod monitor;
mod parse;
mod setup;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(monitor::Monitor::default())
        .setup(|app| {
            let _ = adb::OWN_FOLDER.set(app.path().app_local_data_dir()?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            monitor::devices,
            monitor::android_version,
            monitor::apps,
            monitor::sample,
            monitor::app_memory,
            monitor::app_frames,
            monitor::app_version,
            setup::install_adb
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
