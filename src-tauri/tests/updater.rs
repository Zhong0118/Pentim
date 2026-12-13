//! The release job runs this with the signed bundle, never the installed app.
#![cfg(any(
    all(target_os = "macos", target_arch = "aarch64"),
    all(windows, target_arch = "x86_64")
))]
use serde_json::json;
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    net::TcpListener,
    path::PathBuf,
    time::Duration,
};
use tauri_plugin_updater::{Error, UpdaterExt};

#[test]
#[ignore = "requires a signed release directory in PENTIM_UPDATE_DIR"]
fn signed_platform_update() {
    let dir = PathBuf::from(std::env::var_os("PENTIM_UPDATE_DIR").unwrap());
    let version = env!("CARGO_PKG_VERSION");
    let (target, suffix, path) = if cfg!(windows) {
        ("windows-x86_64", "x64-setup.exe", "pentim.exe")
    } else {
        (
            "darwin-aarch64",
            "arm64.app.tar.gz",
            "Pentim.app/Contents/MacOS/pentim",
        )
    };
    let name = format!("Pentim-{version}-{suffix}");
    let bundle = fs::read(dir.join(&name)).unwrap();
    let signature = fs::read_to_string(dir.join(format!("{name}.sig"))).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let exe = tmp.path().join(path);
    fs::create_dir_all(exe.parent().unwrap()).unwrap();
    fs::write(&exe, b"old").unwrap();

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let manifest = json!({"version":version, "platforms":{(target):{
        "url": format!("{origin}/{name}"), "signature":signature.trim()
    }}})
    .to_string();
    let server = std::thread::spawn(move || {
        let mut corrupt = bundle.clone();
        corrupt[0] ^= 1;
        for body in [manifest.as_bytes(), &corrupt, &bundle, &bundle] {
            let (mut socket, _) = listener.accept().unwrap();
            for line in BufReader::new(&socket).lines() {
                if line.unwrap().is_empty() {
                    break;
                }
            }
            write!(
                socket,
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            )
            .unwrap();
            socket.write_all(body).unwrap();
        }
    });
    let app = tauri::test::mock_builder()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .build(tauri::generate_context!())
        .unwrap();
    let updater = app
        .updater_builder()
        .executable_path(exe.clone())
        .no_proxy()
        .endpoints(vec![origin.parse().unwrap()])
        .unwrap()
        .timeout(Duration::from_secs(15))
        .version_comparator(|_, _| true)
        .build()
        .unwrap();
    tauri::async_runtime::block_on(async {
        let mut update = updater.check().await.unwrap().unwrap();
        update.timeout = Some(Duration::from_secs(30));
        assert!(matches!(
            update.download(|_, _| {}, || {}).await,
            Err(Error::Minisign(_))
        ));
        update.version = "0.0.0".into();
        assert!(matches!(
            update.download(|_, _| {}, || {}).await,
            Err(Error::SignedVersionMismatch { .. })
        ));
        assert_eq!(fs::read(&exe).unwrap(), b"old");
        update.version = version.into();
        // The NSIS installer exits the running process. Exercise it separately in CI.
        #[cfg(windows)]
        assert_eq!(
            update.download(|_, _| {}, || {}).await.unwrap(),
            fs::read(dir.join(&name)).unwrap()
        );
        #[cfg(not(windows))]
        update.download_and_install(|_, _| {}, || {}).await.unwrap();
    });
    server.join().unwrap();
    #[cfg(target_os = "macos")]
    {
        assert!(fs::metadata(&exe).unwrap().len() > 100000);
        assert!(std::process::Command::new("codesign")
            .args(["--verify", "--deep", "--strict"])
            .arg(tmp.path().join("Pentim.app"))
            .status()
            .unwrap()
            .success());
    }
}
