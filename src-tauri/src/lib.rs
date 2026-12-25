mod adb;
mod monitor;
mod parse;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(monitor::Monitor::default())
        .invoke_handler(tauri::generate_handler![
            monitor::devices,
            monitor::android_version,
            monitor::apps,
            monitor::sample,
            monitor::app_memory,
            monitor::app_frames,
            monitor::app_version
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
