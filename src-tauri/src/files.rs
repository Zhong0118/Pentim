use std::fs;
use tauri::ipc::Response;

#[tauri::command]
pub(crate) fn read_local_file(path: String) -> Result<Response, String> {
    fs::read(path)
        .map(Response::new)
        .map_err(|error| format!("无法读取文件：{error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::{InvokeResponseBody, IpcResponse};

    #[test]
    fn docx_contents_reach_the_webview_as_original_bytes() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/base.docx");
        let response = read_local_file(path.to_owned()).unwrap().body().unwrap();
        let InvokeResponseBody::Raw(bytes) = response else {
            panic!("expected a binary IPC payload");
        };
        assert_eq!(bytes, include_bytes!("../../tests/fixtures/base.docx"));
    }
}

#[tauri::command]
pub(crate) async fn preview_original(path: String) -> Result<(), String> {
    let path = std::fs::canonicalize(path).map_err(|_| "原文件已移动或无法读取")?;
    if !path.is_file() {
        return Err("请选择文件".into());
    }
    #[cfg(target_os = "macos")]
    {
        let status = tauri::async_runtime::spawn_blocking(move || {
            std::process::Command::new("/usr/bin/qlmanage")
                .arg("-p")
                .arg(path)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
        if status.success() {
            return Ok(());
        }
    }
    Err("无法打开系统预览".into())
}
