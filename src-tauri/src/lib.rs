mod files;
mod folders;
mod model;
mod secrets;
mod updates;

use files::read_local_file;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, WebviewUrl, WebviewWindowBuilder};

static WINDOW_SEQ: AtomicU64 = AtomicU64::new(1);

#[tauri::command]
async fn open_new_compare_window(app: AppHandle) -> Result<(), String> {
    let id = WINDOW_SEQ.fetch_add(1, Ordering::Relaxed);
    let label = format!("compare-{id}");
    let builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::App("index.html".into()))
        .title("Pentim · 叠迹")
        .inner_size(1320.0, 840.0)
        .min_inner_size(860.0, 580.0);

    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true)
        .tabbing_identifier("com.pentim.app.compare");

    builder.build().map_err(|e| format!("无法新建窗口：{e}"))?;
    Ok(())
}

#[tauri::command]
async fn open_preview_window(app: AppHandle, token: String) -> Result<(), String> {
    if token.len() != 36 || !token.bytes().all(|v| v.is_ascii_hexdigit() || v == b'-') {
        return Err("预览标识无效".into());
    }
    WebviewWindowBuilder::new(
        &app,
        format!("preview-{token}"),
        WebviewUrl::App(format!("index.html?preview={token}").into()),
    )
    .title("Pentim · 快速查看原件")
    .inner_size(940.0, 740.0)
    .min_inner_size(540.0, 380.0)
    .center()
    .build()
    .map_err(|e| format!("无法打开预览窗口：{e}"))?;
    Ok(())
}

#[tauri::command]
fn emit_open_settings(app: AppHandle) -> Result<(), String> {
    app.emit("pentim://open-settings", ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_download_page() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let status = tauri::async_runtime::spawn_blocking(|| {
            std::process::Command::new("/usr/bin/open")
                .arg("https://pentim.moclab.top/")
                .status()
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
        if status.success() {
            return Ok(());
        }
    }
    #[cfg(windows)]
    {
        use windows_sys::{core::w, Win32::UI::Shell::ShellExecuteW};
        // Only the fixed project URL is handed to the OS.
        let result = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                w!("open"),
                w!("https://pentim.moclab.top/"),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if result as isize > 32 {
            return Ok(());
        }
    }
    Err("无法打开官网下载页".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::Installation::default())
        .invoke_handler(tauri::generate_handler![
            read_local_file,
            files::local_file_stamp,
            files::inspect_paths,
            folders::compare_folders,
            model::post_model,
            secrets::read_preset_secret,
            secrets::write_preset_secret,
            secrets::delete_preset_secret,
            open_preview_window,
            open_download_page,
            updates::update_pentim,
            updates::restart_updated_pentim,
            open_new_compare_window,
            emit_open_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pentim");
}
