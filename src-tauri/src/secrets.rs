#[cfg(target_os = "macos")]
use security_framework::{base::Error, passwords::*};

const SERVICE: &str = "com.pentim.app.model-presets";
fn validate(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 80
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err("无效的模型预设标识".into());
    }
    Ok(())
}
#[cfg(target_os = "macos")]
fn message(error: Error) -> String {
    format!("无法访问 macOS 钥匙串（{}），请解锁后重试", error.code())
}

#[cfg(windows)]
fn windows_entry(id: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, id).map_err(|_| "无法初始化 Windows 凭据管理器".into())
}

#[tauri::command]
pub(crate) fn read_preset_secret(id: String) -> Result<String, String> {
    validate(&id)?;
    #[cfg(target_os = "macos")]
    match get_generic_password(SERVICE, &id) {
        Ok(bytes) => String::from_utf8(bytes).map_err(|_| "密钥编码异常".into()),
        Err(e) if e.code() == -25300 => Ok(String::new()), // errSecItemNotFound
        Err(e) => Err(message(e)),
    }
    #[cfg(windows)]
    match windows_entry(&id)?.get_password() {
        Ok(key) => Ok(key),
        Err(keyring::Error::NoEntry) => Ok(String::new()),
        Err(_) => Err("无法读取 Windows 凭据管理器".into()),
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    Err("本构建未提供系统钥匙串".into())
}

#[tauri::command]
pub(crate) fn write_preset_secret(id: String, key: String) -> Result<(), String> {
    validate(&id)?;
    #[cfg(target_os = "macos")]
    return set_generic_password(SERVICE, &id, key.as_bytes()).map_err(message);
    #[cfg(windows)]
    return windows_entry(&id)?
        .set_password(&key)
        .map_err(|_| "无法写入 Windows 凭据管理器".into());
    #[cfg(not(any(target_os = "macos", windows)))]
    Err("本构建未提供系统钥匙串".into())
}

#[tauri::command]
pub(crate) fn delete_preset_secret(id: String) -> Result<(), String> {
    validate(&id)?;
    #[cfg(target_os = "macos")]
    match delete_generic_password(SERVICE, &id) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == -25300 => Ok(()),
        Err(e) => Err(message(e)),
    }
    #[cfg(windows)]
    match windows_entry(&id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("无法删除 Windows 凭据".into()),
    }
    #[cfg(not(any(target_os = "macos", windows)))]
    Err("本构建未提供系统钥匙串".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_ids_before_accessing_keychain() {
        assert!(read_preset_secret("../invalid".into()).is_err());
        assert!(write_preset_secret("".into(), "synthetic".into()).is_err());
        assert!(delete_preset_secret("x".repeat(81)).is_err());
    }

    #[test]
    #[cfg(any(target_os = "macos", windows))]
    #[ignore = "uses the OS credential store"]
    fn keychain_preset_round_trip_and_idempotent_delete() {
        let id = format!(
            "test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        assert!(read_preset_secret(id.clone()).unwrap().is_empty());
        for value in ["测试密钥一", "replacement"] {
            write_preset_secret(id.clone(), value.to_string()).unwrap();
            assert!(read_preset_secret(id.clone()).unwrap() == value);
        }
        delete_preset_secret(id.clone()).unwrap();
        assert!(read_preset_secret(id.clone()).unwrap().is_empty());
        delete_preset_secret(id).unwrap();
    }
}
