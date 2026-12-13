use std::fs;
use std::io::{self, Read};
use tauri::ipc::Response;

#[cfg(not(windows))]
pub(super) fn file_stamp(meta: &fs::Metadata) -> io::Result<String> {
    if !meta.is_file() {
        return Err(io::Error::other("此路径不是普通文件"));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        Ok(format!(
            "{}:{}:{}:{}:{}:{}:{}",
            meta.dev(),
            meta.ino(),
            meta.len(),
            meta.mtime(),
            meta.mtime_nsec(),
            meta.ctime(),
            meta.ctime_nsec()
        ))
    }
    #[cfg(not(unix))]
    {
        Ok(format!("{}:{:?}", meta.len(), meta.modified()?))
    }
}

#[cfg(windows)]
pub(super) fn handle_stamp(file: &fs::File) -> io::Result<String> {
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::{
        GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION,
    };
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // The file handle remains open and info is writable for the duration of this call.
    if unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(format!(
        "{}:{}:{}:{}:{}:{}:{}",
        info.dwVolumeSerialNumber,
        info.nFileIndexHigh,
        info.nFileIndexLow,
        info.nFileSizeHigh,
        info.nFileSizeLow,
        info.ftLastWriteTime.dwHighDateTime,
        info.ftLastWriteTime.dwLowDateTime
    ))
}

#[cfg(not(windows))]
pub(super) fn handle_stamp(file: &fs::File) -> io::Result<String> {
    file_stamp(&file.metadata()?)
}

pub(super) fn path_stamp(path: &std::path::Path) -> io::Result<String> {
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        let file = fs::File::options().read(true).access_mode(0).open(path)?;
        handle_stamp(&file)
    }
    #[cfg(not(windows))]
    file_stamp(&fs::metadata(path)?)
}

#[tauri::command(async)]
pub(crate) fn local_file_stamp(path: String) -> Result<String, String> {
    path_stamp(std::path::Path::new(&path)).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub(crate) fn read_local_file(
    path: String,
    expected_stamp: Option<String>,
) -> Result<Response, String> {
    let read = || -> io::Result<Vec<u8>> {
        let mut file = fs::File::open(&path)?;
        let opened = handle_stamp(&file)?;
        let changed = || io::Error::other("文件正在保存，请稍后重试");
        if expected_stamp.is_some_and(|s| s != opened) {
            return Err(changed());
        }
        let mut bytes = Vec::new();
        file.read_to_end(&mut bytes)?;
        // Editors may replace the path with a new inode while this handle is still open.
        if opened != path_stamp(std::path::Path::new(&path))? {
            return Err(changed());
        }
        Ok(bytes)
    };
    read()
        .map(Response::new)
        .map_err(|e| format!("无法读取文件：{e}"))
}

#[tauri::command]
pub(crate) fn inspect_paths(paths: Vec<String>) -> Result<Vec<&'static str>, String> {
    paths
        .iter()
        .map(|path| {
            let meta = fs::metadata(path).map_err(|err| format!("无法检查 {path}：{err}"))?;
            if meta.is_dir() {
                Ok("directory")
            } else if meta.is_file() {
                Ok("file")
            } else {
                Err(format!("此路径不是普通文件或文件夹：{path}"))
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::{InvokeResponseBody, IpcResponse};

    #[test]
    fn detects_files_and_directories_in_input_order() {
        let dir = env!("CARGO_MANIFEST_DIR");
        assert_eq!(
            inspect_paths(vec![dir.into(), format!("{dir}/Cargo.toml")]).unwrap(),
            ["directory", "file"]
        );
        assert!(inspect_paths(vec![format!("{dir}/absent-test-path")]).is_err());
    }

    #[test]
    fn detects_same_size_atomic_saves_and_rejects_a_stale_read() {
        let dir = std::env::temp_dir().join(format!("pentim-refresh-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("article.md");
        let path = file.to_str().unwrap().to_owned();
        fs::write(&file, b"one").unwrap();
        let original = local_file_stamp(path.clone()).unwrap();
        assert_eq!(local_file_stamp(path.clone()).unwrap(), original);
        fs::write(dir.join("temp"), b"two").unwrap();
        fs::rename(dir.join("temp"), &file).unwrap();
        let saved = local_file_stamp(path.clone()).unwrap();
        assert_ne!(saved, original);
        assert!(read_local_file(path.clone(), Some(original)).is_err());
        let body = read_local_file(path.clone(), Some(saved))
            .unwrap()
            .body()
            .unwrap();
        assert!(matches!(body, InvokeResponseBody::Raw(bytes) if bytes == b"two"));
        fs::remove_dir_all(dir).unwrap();
        assert!(local_file_stamp(path).is_err());
    }

    #[test]
    fn docx_contents_reach_the_webview_as_original_bytes() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/base.docx");
        let response = read_local_file(path.to_owned(), None)
            .unwrap()
            .body()
            .unwrap();
        let InvokeResponseBody::Raw(bytes) = response else {
            panic!("expected a binary IPC payload");
        };
        assert_eq!(bytes, include_bytes!("../../tests/fixtures/base.docx"));
    }
}
