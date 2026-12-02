use serde_json::Value;
use std::{
    collections::BTreeMap,
    io::Write,
    process::{Command, Stdio},
};

// curl reads credentials and document excerpts on stdin, outside the process argument list.
fn quoted(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
}

fn post(
    url: String,
    headers: BTreeMap<String, String>,
    body: Value,
) -> Result<(u16, String), String> {
    let endpoint = tauri::Url::parse(&url).map_err(|_| "接口地址无效")?;
    if !matches!(endpoint.scheme(), "https" | "http") || endpoint.host().is_none() {
        return Err("仅支持 HTTP(S) 模型接口".into());
    }
    let mut options = format!("url = \"{}\"\n", quoted(endpoint.as_str()));
    for (name, value) in headers {
        if !matches!(
            name.as_str(),
            "Content-Type" | "Authorization" | "x-api-key" | "anthropic-version"
        ) || value.chars().any(char::is_control)
        {
            return Err("接口请求头无效".into());
        }
        options.push_str(&format!("header = \"{}: {}\"\n", name, quoted(&value)));
    }
    options.push_str(&format!(
        "data-binary = \"{}\"\n",
        quoted(&body.to_string())
    ));
    let mut child = Command::new("/usr/bin/curl")
        .args([
            "-q",
            "--silent",
            "--proto",
            "=https,http",
            "--max-time",
            "45",
            "--max-filesize",
            "4194304",
            "--write-out",
            "\n%{http_code}",
            "--config",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "无法启动系统网络客户端")?;
    child
        .stdin
        .take()
        .ok_or("无法建立连接")?
        .write_all(options.as_bytes())
        .map_err(|_| "发送失败")?;
    let output = child.wait_with_output().map_err(|_| "读取模型响应失败")?;
    if output.status.code() == Some(28) {
        return Err("模型请求超时，请稍后重试".into());
    }
    if !output.status.success() {
        return Err("连接失败，请检查网络、证书与接口地址".into());
    }
    let raw = String::from_utf8(output.stdout).map_err(|_| "接口响应编码异常")?;
    let (body, code) = raw.rsplit_once('\n').ok_or("接口响应不完整")?;
    Ok((
        code.parse().map_err(|_| "接口响应状态无效")?,
        body.to_owned(),
    ))
}

#[tauri::command]
pub(crate) async fn post_model(
    url: String,
    headers: BTreeMap<String, String>,
    body: Value,
) -> Result<(u16, String), String> {
    tauri::async_runtime::spawn_blocking(move || post(url, headers, body))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Read},
        net::TcpListener,
        thread,
    };

    #[test]
    fn native_transport_round_trips_relay_request_and_authentication_error() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = server.local_addr().unwrap();
        let handle = thread::spawn(move || {
            let (mut conn, _) = server.accept().unwrap();
            let mut reader = BufReader::new(&conn);
            let mut headers = String::new();
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                if line == "\r\n" {
                    break;
                }
                headers.push_str(&line);
            }
            assert!(headers.starts_with("POST /gateway/v1/chat/completions HTTP/"));
            assert!(headers.contains("Authorization: Bearer local-test"));
            let count = headers
                .lines()
                .find_map(|line| {
                    line.to_lowercase()
                        .strip_prefix("content-length:")?
                        .trim()
                        .parse::<usize>()
                        .ok()
                })
                .unwrap();
            let mut body = vec![0; count];
            reader.read_exact(&mut body).unwrap();
            assert_eq!(
                serde_json::from_slice::<Value>(&body).unwrap()["prompt"],
                "中\n文 \"test\""
            );
            conn.write_all(
                b"HTTP/1.1 401 Unauthorized\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}",
            )
            .unwrap();
        });
        let headers = BTreeMap::from([("Authorization".into(), "Bearer local-test".into())]);
        assert_eq!(
            post(
                format!("http://{addr}/gateway/v1/chat/completions"),
                headers,
                serde_json::json!({"prompt": "中\n文 \"test\""})
            )
            .unwrap(),
            (401, "{}".into())
        );
        handle.join().unwrap();
    }
}
