use crate::files::{handle_stamp, path_stamp};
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
    File { size: u64, stamp: String },
    Link,
    Other,
}

fn inventory(root: &Path) -> io::Result<BTreeMap<PathBuf, Entry>> {
    let mut result = BTreeMap::new();
    let mut pending = vec![PathBuf::new()];
    while let Some(dir) = pending.pop() {
        let directory = root.join(&dir);
        let contents = fs::read_dir(&directory)
            .map_err(|e| io::Error::new(e.kind(), format!("「{}」：{e}", directory.display())))?;
        for item in contents {
            let item = item?;
            let path = dir.join(item.file_name());
            let kind = item.file_type()?;
            #[cfg(windows)]
            if kind.is_dir() {
                use std::os::windows::fs::MetadataExt;
                if item.metadata()?.file_attributes()
                    & windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT
                    != 0
                {
                    result.insert(path, Entry::Other);
                    continue;
                }
            }
            let entry = if kind.is_dir() {
                pending.push(path.clone());
                Entry::Directory
            } else if kind.is_symlink() {
                Entry::Link
            } else if kind.is_file() {
                let meta = item.metadata()?;
                Entry::File {
                    size: meta.len(),
                    #[cfg(windows)]
                    stamp: path_stamp(&item.path())?,
                    #[cfg(not(windows))]
                    stamp: crate::files::file_stamp(&meta)?,
                }
            } else {
                Entry::Other
            };
            result.insert(path, entry);
        }
    }
    Ok(result)
}

fn same_content(
    left: &Path,
    right: &Path,
    left_stamp: &str,
    right_stamp: &str,
) -> io::Result<bool> {
    let mut a = File::open(left)?;
    let mut b = File::open(right)?;
    let changing = || io::Error::other("比较期间文件有变化，请稍后重试");
    if handle_stamp(&a)? != left_stamp || handle_stamp(&b)? != right_stamp {
        return Err(changing());
    }
    let mut x = [0; 65536];
    let mut y = [0; 65536];
    let equal = loop {
        let n = a.read(&mut x)?;
        if n == 0 {
            break b.read(&mut y[..1])? == 0;
        }
        match b.read_exact(&mut y[..n]) {
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => break false,
            result => result?,
        }
        if x[..n] != y[..n] {
            break false;
        }
    };
    if path_stamp(left)? != left_stamp || path_stamp(right)? != right_stamp {
        return Err(changing());
    }
    Ok(equal)
}

// The requesting window retains only the last successful scan of this directory pair.
type KnownFiles = BTreeMap<String, (String, bool)>;

fn compare(
    left: &Path,
    right: &Path,
    previous: &KnownFiles,
    mut compare_bytes: impl FnMut(&Path, &Path, &str, &str) -> io::Result<bool>,
) -> io::Result<Vec<Value>> {
    let a = inventory(left)?;
    let b = inventory(right)?;
    let mut result = vec![];
    for path in a.keys().chain(b.keys()).collect::<BTreeSet<_>>() {
        let name = path
            .to_str()
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "文件名无法转换为 UTF-8"))?;
        #[cfg(windows)]
        let normalized = name.replace('\\', "/");
        #[cfg(windows)]
        let name = normalized.as_str();
        let (l, r) = (a.get(path), b.get(path));
        let mut content_stamp = None;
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
            (
                Some(Entry::File { size: x, stamp: ls }),
                Some(Entry::File { size: y, stamp: rs }),
            ) if x == y => {
                let stamp = format!("{ls}/{rs}");
                let equal = match previous.get(name) {
                    Some((old, equal)) if *old == stamp => *equal,
                    _ => compare_bytes(&left.join(path), &right.join(path), ls, rs)?,
                };
                content_stamp = Some(stamp);
                if equal {
                    "same"
                } else {
                    "modified"
                }
            }
            _ if l == r => "same",
            _ => "modified",
        };
        let mut row = json!({"path": name, "status": status, "directory": matches!(r.or(l), Some(Entry::Directory)),
            "filePair": matches!((l,r), (Some(Entry::File { .. }), Some(Entry::File { .. })))});
        if let Some(stamp) = content_stamp {
            row["contentStamp"] = Value::String(stamp);
        }
        result.push(row);
    }
    Ok(result)
}

#[tauri::command]
pub(crate) async fn compare_folders(
    left: String,
    right: String,
    previous: Option<KnownFiles>,
) -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compare(
            Path::new(&left),
            Path::new(&right),
            &previous.unwrap_or_default(),
            same_content,
        )
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("无法完整读取文件夹：{e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn refresh_reuses_verified_bytes_and_finds_changes_below_the_root() {
        let root =
            std::env::temp_dir().join(format!("pentim-folder-refresh-{}", std::process::id()));
        let a = root.join("a");
        let b = root.join("b");
        for dir in [&a, &b] {
            fs::create_dir_all(dir.join("nested")).unwrap();
            fs::write(dir.join("stable"), b"long reference").unwrap();
            fs::write(dir.join("gone"), b"old").unwrap();
            fs::write(dir.join("nested/amount"), b"100").unwrap();
        }
        let mut known = KnownFiles::new();
        let mut scan = |expected_reads: &[&str]| {
            let mut reads = Vec::new();
            let rows = compare(&a, &b, &known, |l, r, ls, rs| {
                reads.push(
                    l.strip_prefix(&a)
                        .unwrap()
                        .to_str()
                        .unwrap()
                        .replace('\\', "/"),
                );
                same_content(l, r, ls, rs)
            })
            .unwrap();
            assert_eq!(reads, expected_reads);
            known = rows
                .iter()
                .filter_map(|row| {
                    Some((
                        row["path"].as_str()?.to_owned(),
                        (
                            row["contentStamp"].as_str()?.to_owned(),
                            row["status"] == "same",
                        ),
                    ))
                })
                .collect();
            rows
        };
        scan(&["gone", "nested/amount", "stable"]);
        scan(&[]);
        let amount = b.join("nested/amount");
        let mtime = fs::metadata(&amount).unwrap().modified().unwrap();
        let temp = b.join("nested/.save");
        fs::write(&temp, b"120").unwrap();
        File::options()
            .write(true)
            .open(&temp)
            .unwrap()
            .set_modified(mtime)
            .unwrap();
        fs::rename(temp, &amount).unwrap();
        fs::remove_file(b.join("gone")).unwrap();
        fs::write(b.join("nested/new"), []).unwrap();
        let rows = scan(&["nested/amount"]);
        let changed: Vec<_> = rows
            .iter()
            .filter(|r| r["status"] != "same")
            .map(|r| (r["path"].as_str().unwrap(), r["status"].as_str().unwrap()))
            .collect();
        assert_eq!(
            changed,
            [
                ("gone", "removed"),
                ("nested/amount", "modified"),
                ("nested/new", "added")
            ]
        );
        scan(&[]);
        fs::write(a.join("nested/amount"), b"120").unwrap();
        assert_eq!(
            scan(&["nested/amount"])
                .iter()
                .find(|r| r["path"] == "nested/amount")
                .unwrap()["status"],
            "same"
        );
        fs::rename(&b, root.join("moved")).unwrap();
        let error = compare(&a, &b, &known, same_content).unwrap_err();
        assert!(error.to_string().contains(b.to_str().unwrap()));
        fs::remove_dir_all(root).unwrap();
    }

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
        let rows = compare(&a, &b, &KnownFiles::new(), same_content).unwrap();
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
