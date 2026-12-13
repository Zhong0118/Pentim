use serde_json::{json, Value};
use std::{path::Path, time::Duration};
use tauri::{async_runtime::Mutex, ipc::Channel, AppHandle, State};
use tauri_plugin_updater::{Error, UpdaterExt};

// All comparison windows share one installation and one pending restart.
#[derive(Default)]
pub struct Installation(Mutex<Option<Pending>>);

struct Pending {
    version: String,
    // NSIS exits the current process, so wait for an explicit restart.
    #[cfg(windows)]
    installer: (tauri_plugin_updater::Update, Vec<u8>),
}

fn installed_bundle(exe: &Path) -> bool {
    exe.ends_with("Contents/MacOS/pentim")
        && exe.ancestors().nth(3).and_then(Path::extension) == Some("app".as_ref())
        && !exe.starts_with("/Volumes")
        && !exe.iter().any(|part| part == "AppTranslocation")
}

fn valid_asset(version: &str, url: &str, windows: bool) -> bool {
    let suffix = if windows {
        "x64-setup.exe"
    } else {
        "arm64.app.tar.gz"
    };
    !version.contains(['-', '+'])
        && url == format!("https://github.com/Zhong0118/Pentim/releases/download/v{version}/Pentim-{version}-{suffix}")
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
    if let Some(pending) = &*installed {
        return Ok(Some(pending.version.clone()));
    }
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|_| "无法初始化更新，请从官网重新安装")?;
    let Some(mut update) = updater.check().await.map_err(|e| match e {
        // Releases through 0.1.3 only advertised the DMG.
        Error::Serialization(_) => "legacy-manifest",
        Error::TargetsNotFound(_) | Error::TargetNotFound(_) => "暂无适用于此平台的更新包",
        _ => "无法获取更新信息，请检查网络后重试",
    })?
    else {
        return Ok(None);
    };
    if cfg!(windows) {
        if !cfg!(target_arch = "x86_64") || cfg!(debug_assertions) {
            return Err("请从 Windows x64 正式安装版检查更新".into());
        }
    } else if !cfg!(all(target_os = "macos", target_arch = "aarch64"))
        || !std::env::current_exe().is_ok_and(|exe| installed_bundle(&exe))
    {
        return Err("请将 Pentim 移至「应用程序」文件夹，重新打开后再更新".into());
    }
    let version = update.version.clone();
    if !valid_asset(&version, update.download_url.as_str(), cfg!(windows)) {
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
    #[cfg(not(windows))]
    {
        let _ = progress.send(json!({"phase":"install","version":version}));
        tauri::async_runtime::spawn_blocking(move || update.install(bytes))
            .await
            .map_err(|_| "安装中断，请重新检查更新")?
            .map_err(|_| "安装失败，请检查磁盘空间和应用程序文件夹的写入权限")?;
    }
    *installed = Some(Pending {
        version: version.clone(),
        #[cfg(windows)]
        installer: (update, bytes),
    });
    Ok(Some(version))
}

#[tauri::command]
pub async fn restart_updated_pentim(
    app: AppHandle,
    state: State<'_, Installation>,
) -> Result<(), String> {
    let mut guard = state.0.try_lock().map_err(|_| "正在更新，请稍后再试")?;
    let pending = guard.take().ok_or("尚未完成更新准备")?;
    #[cfg(windows)]
    {
        let _ = app;
        // Keep the verified payload for retry if the installer cannot be launched.
        let (pending, result) = tauri::async_runtime::spawn_blocking(move || {
            let result = pending.installer.0.install(&pending.installer.1);
            (pending, result)
        })
        .await
        .map_err(|_| "无法启动安装程序")?;
        *guard = Some(pending);
        result.map_err(|_| "安装程序未启动，请重试".into())
    }
    #[cfg(not(windows))]
    {
        *guard = Some(pending);
        drop(guard);
        app.request_restart();
        Ok(())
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
        let exe = url.replace("arm64.app.tar.gz", "x64-setup.exe");
        assert!(valid_asset("1.2.3", &exe, true));
        assert!(!valid_asset("1.2.3", &exe, false));
        assert!(!valid_asset("1.2.3", url, true));
        assert!(valid_asset("1.2.3", url, false));
        assert!(!valid_asset("1.2.4", url, false));
        assert!(!valid_asset(
            "1.2.3",
            &url.replace("github.com", "example.com"),
            false
        ));
        assert!(!valid_asset(
            "1.2.3-rc",
            &url.replace("1.2.3", "1.2.3-rc"),
            false
        ));
    }
}
