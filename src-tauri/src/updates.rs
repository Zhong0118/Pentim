use serde_json::{json, Value};
use std::{path::Path, time::Duration};
use tauri::{async_runtime::Mutex, ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Error, UpdaterExt};

// All comparison windows share one installation and one pending restart.
#[derive(Default)]
pub struct Installation(Mutex<Option<String>>);

fn installed_bundle(exe: &Path) -> bool {
    exe.ends_with("Contents/MacOS/pentim")
        && exe.ancestors().nth(3).and_then(Path::extension) == Some("app".as_ref())
        && !exe.starts_with("/Volumes")
        && !exe.iter().any(|part| part == "AppTranslocation")
}

fn valid_asset(version: &str, url: &str) -> bool {
    !version.contains(['-', '+'])
        && url == format!("https://github.com/Zhong0118/Pentim/releases/download/v{version}/Pentim-{version}-arm64.app.tar.gz")
}

#[tauri::command]
pub async fn update_pentim(
    app: AppHandle,
    state: State<'_, Installation>,
    progress: Channel<Value>,
) -> Result<Option<String>, String> {
    let mut installed = state
        .0
        .try_lock()
        .map_err(|_| "另一个窗口正在更新，请稍后再试")?;
    if installed.is_some() {
        return Ok(installed.clone());
    }
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|_| "无法初始化更新，请从官网重新安装")?;
    let Some(mut update) = updater.check().await.map_err(|e| match e {
        // Releases through 0.1.3 only advertised the DMG.
        Error::Serialization(_) => "legacy-manifest",
        Error::TargetsNotFound(_) | Error::TargetNotFound(_) => "暂无适用于此 Mac 的更新包",
        _ => "无法获取更新信息，请检查网络后重试",
    })?
    else {
        return Ok(None);
    };
    if !cfg!(all(target_os = "macos", target_arch = "aarch64"))
        || !std::env::current_exe().is_ok_and(|exe| installed_bundle(&exe))
    {
        return Err("请将 Pentim 移至「应用程序」文件夹，重新打开后再更新".into());
    }
    let version = update.version.clone();
    if !valid_asset(&version, update.download_url.as_str()) {
        return Err("更新包地址或版本异常，已停止更新".into());
    }
    update.timeout = Some(Duration::from_secs(300));
    let mut downloaded = 0u64;
    let mut last_sent = 0;
    let _ = progress.send(json!({"phase":"download","version":version,"bytes":0}));
    let bytes = update.download(|size, total| {
        downloaded += size as u64;
        if downloaded - last_sent >= 128 * 1024 || total == Some(downloaded) {
            last_sent = downloaded;
            let _ = progress.send(json!({"phase":"download","version":version,"bytes":downloaded,"total":total}));
        }
    }, || {
        let _ = progress.send(json!({"phase":"verify","version":version}));
    }).await.map_err(|e| match e {
        Error::Network(_) | Error::Reqwest(_) => "下载中断，请检查网络后重试",
        _ => "更新包签名或版本校验失败，未安装",
    })?;
    let _ = progress.send(json!({"phase":"install","version":version}));
    tauri::async_runtime::spawn_blocking(move || update.install(bytes))
        .await
        .map_err(|_| "安装中断，请重新检查更新")?
        .map_err(|_| "安装失败，请检查磁盘空间和应用程序文件夹的写入权限")?;
    *installed = Some(version);
    Ok(installed.clone())
}

#[tauri::command]
pub async fn restart_updated_pentim(
    app: AppHandle,
    state: State<'_, Installation>,
) -> Result<(), String> {
    if state
        .0
        .try_lock()
        .is_ok_and(|installed| installed.is_some())
    {
        app.request_restart();
        Ok(())
    } else {
        Err("尚未完成安装".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_update_installed_apps() {
        assert!(installed_bundle(Path::new(
            "/Applications/Pentim.app/Contents/MacOS/pentim"
        )));
        for path in [
            "/tmp/target/debug/pentim",
            "/Volumes/Pentim/Pentim.app/Contents/MacOS/pentim",
            "/private/var/AppTranslocation/tmp/Pentim.app/Contents/MacOS/pentim",
        ] {
            assert!(!installed_bundle(Path::new(path)));
        }
    }

    #[test]
    fn asset_must_match_the_stable_release_and_target() {
        let url = "https://github.com/Zhong0118/Pentim/releases/download/v1.2.3/Pentim-1.2.3-arm64.app.tar.gz";
        assert!(valid_asset("1.2.3", url));
        assert!(!valid_asset("1.2.4", url));
        assert!(!valid_asset(
            "1.2.3",
            &url.replace("github.com", "example.com")
        ));
        assert!(!valid_asset("1.2.3-rc", &url.replace("1.2.3", "1.2.3-rc")));
    }
}
