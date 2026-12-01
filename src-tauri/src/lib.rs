use base64::Engine as _;
use serde::Serialize;
use std::fs;
use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use tauri::{AppHandle, Emitter, WebviewUrl, WebviewWindowBuilder};

static WINDOW_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFilePayload {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub ext: String,
    pub magic_mime: Option<String>,
    pub text: Option<String>,
    pub data_url: Option<String>,
}

fn sniff_magic_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.starts_with(b"%PDF-") {
        return Some("application/pdf");
    }
    if bytes.starts_with(&[0x50, 0x4B, 0x03, 0x04]) {
        return Some("application/zip");
    }
    None
}

#[tauri::command]
fn read_local_file(path: String) -> Result<LocalFilePayload, String> {
    let p = Path::new(&path);
    let bytes = fs::read(p).map_err(|e| format!("无法读取文件：{e}"))?;
    let size = bytes.len() as u64;
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("未命名文件")
        .to_string();
    let ext = p
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let magic = sniff_magic_mime(&bytes);
    let is_image = matches!(
        magic,
        Some("image/png" | "image/jpeg" | "image/webp" | "image/gif")
    ) || matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif" | "svg");

    let (text, data_url) = if is_image {
        let mime = magic.unwrap_or(match ext.as_str() {
            "svg" => "image/svg+xml",
            "jpg" | "jpeg" => "image/jpeg",
            "webp" => "image/webp",
            "gif" => "image/gif",
            _ => "image/png",
        });
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        (None, Some(format!("data:{mime};base64,{b64}")))
    } else if matches!(
        magic,
        Some("application/pdf" | "application/zip")
    ) || matches!(ext.as_str(), "pdf" | "docx" | "doc" | "xlsx" | "xls" | "pptx")
    {
        (None, None)
    } else {
        (Some(String::from_utf8_lossy(&bytes).into_owned()), None)
    };

    Ok(LocalFilePayload {
        name,
        path,
        size,
        ext,
        magic_mime: magic.map(String::from),
        text,
        data_url,
    })
}

#[tauri::command]
fn open_new_compare_window(app: AppHandle) -> Result<(), String> {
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
fn emit_open_settings(app: AppHandle) -> Result<(), String> {
    app.emit("pentim://open-settings", ())
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            read_local_file,
            open_new_compare_window,
            emit_open_settings
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pentim");
}
