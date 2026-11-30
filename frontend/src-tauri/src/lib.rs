#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_push::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    builder
        // In-app updates are desktop-only; mobile updates go through the stores.
        .plugin(tauri_plugin_process::init())
        // The updater aborts startup without its config, which CI injects only when signing is set up.
        .setup(|app| {
            if app.config().plugins.0.contains_key("updater") {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            Ok(())
        })
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .run(tauri::generate_context!())
        .expect("error while running tauri application");

    #[cfg(any(target_os = "android", target_os = "ios"))]
    builder.run(tauri::generate_context!()).expect("error while running Tauri application");
}
