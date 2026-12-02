use serde_json::{json, Value};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
};

#[derive(PartialEq)]
enum Entry {
    Directory,
    File(u64),
    Link,
    Other,
}

fn inventory(root: &Path) -> io::Result<BTreeMap<PathBuf, Entry>> {
    let mut result = BTreeMap::new();
    let mut pending = vec![PathBuf::new()];
    while let Some(dir) = pending.pop() {
        for item in fs::read_dir(root.join(dir.as_path()))? {
            let item = item?;
            let path = dir.join(item.file_name());
            let kind = item.file_type()?;
            let entry = if kind.is_dir() {
                pending.push(path.clone());
                Entry::Directory
            } else if kind.is_symlink() {
                Entry::Link
            } else if kind.is_file() {
                Entry::File(item.metadata()?.len())
            } else {
                Entry::Other
            };
            result.insert(path, entry);
        }
    }
    Ok(result)
}

fn same_content(left: &Path, right: &Path) -> io::Result<bool> {
    let mut a = File::open(left)?;
    let mut b = File::open(right)?;
    let mut x = [0; 65536];
    let mut y = [0; 65536];
    loop {
        let n = a.read(&mut x)?;
        if n == 0 {
            return Ok(b.read(&mut y[..1])? == 0);
        }
        match b.read_exact(&mut y[..n]) {
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(false),
            result => result?,
        }
        if x[..n] != y[..n] {
            return Ok(false);
        }
    }
}

fn compare(left: &Path, right: &Path) -> io::Result<Vec<Value>> {
    let a = inventory(left)?;
    let b = inventory(right)?;
    let mut result = vec![];
    for path in a.keys().chain(b.keys()).collect::<BTreeSet<_>>() {
        let (l, r) = (a.get(path), b.get(path));
        let status = match (l, r) {
            (None, _) => "added",
            (_, None) => "removed",
            (Some(Entry::Other), _) | (_, Some(Entry::Other)) => "unchecked",
            (Some(Entry::Link), Some(Entry::Link)) => {
                if fs::read_link(left.join(path))? == fs::read_link(right.join(path))? {
                    "same"
                } else {
                    "modified"
                }
            }
            (Some(Entry::File(x)), Some(Entry::File(y))) if x == y => {
                if same_content(&left.join(path), &right.join(path))? {
                    "same"
                } else {
                    "modified"
                }
            }
            _ if l == r => "same",
            _ => "modified",
        };
        let name = path
            .to_str()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "文件名无法转换为 UTF-8"))?;
        result.push(json!({"path": name, "status": status, "directory": matches!(r.or(l), Some(Entry::Directory)),
            "filePair": matches!((l,r), (Some(Entry::File(_)),Some(Entry::File(_))))}));
    }
    Ok(result)
}

#[tauri::command]
pub(crate) async fn compare_folders(left: String, right: String) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || compare(Path::new(&left), Path::new(&right)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("无法完整读取文件夹：{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn compares_equal_length_bytes_empty_directories_and_links() {
        let root = std::env::temp_dir().join(format!("pentim-folder-test-{}", std::process::id()));
        let a = root.join("a");
        let b = root.join("b");
        fs::create_dir_all(a.join("empty")).unwrap();
        fs::create_dir_all(&b).unwrap();
        fs::write(a.join("amount"), "100").unwrap();
        fs::write(b.join("amount"), "120").unwrap();
        fs::write(b.join("new"), []).unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(".", a.join("loop")).unwrap();
            std::os::unix::fs::symlink(".", b.join("loop")).unwrap();
        }
        let rows = compare(&a, &b).unwrap();
        let status = |path: &str| {
            rows.iter().find(|r| r["path"] == path).unwrap()["status"]
                .as_str()
                .unwrap()
        };
        assert_eq!(status("amount"), "modified");
        assert_eq!(status("empty"), "removed");
        assert_eq!(status("new"), "added");
        #[cfg(unix)]
        assert_eq!(status("loop"), "same");
        fs::remove_dir_all(root).unwrap();
    }
}
