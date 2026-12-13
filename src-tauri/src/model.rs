use serde_json::Value;
use std::{collections::BTreeMap, time::Duration};

fn connection_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "模型请求超时，请稍后重试".into()
    } else {
        "连接失败，请检查网络、证书与接口地址".into()
    }
}

#[tauri::command]
pub(crate) async fn post_model(
    url: String,
    headers: BTreeMap<String, String>,
    body: Value,
) -> Result<(u16, String), String> {
    let endpoint = tauri::Url::parse(&url).map_err(|_| "接口地址无效")?;
    if !matches!(endpoint.scheme(), "https" | "http")
        || endpoint.host().is_none()
        || !endpoint.username().is_empty()
        || endpoint.password().is_some()
    {
        return Err("仅支持 HTTP(S) 模型接口".into());
    }
    // Use the same TLS provider as the updater, even if AI is used first.
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let mut client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .redirect(reqwest::redirect::Policy::none());
    if matches!(
        endpoint.host_str(),
        Some("localhost" | "127.0.0.1" | "[::1]")
    ) {
        client = client.no_proxy();
    }
    let mut request = client.build().map_err(connection_error)?.post(endpoint);
    for (name, value) in headers {
        if !matches!(
            name.as_str(),
            "Content-Type" | "Authorization" | "x-api-key" | "anthropic-version"
        ) || value.chars().any(char::is_control)
        {
            return Err("接口请求头无效".into());
        }
        request = request.header(name, value);
    }
    let mut response = request
        .body(body.to_string())
        .send()
        .await
        .map_err(connection_error)?;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(connection_error)? {
        if bytes.len() + chunk.len() > 4 * 1024 * 1024 {
            return Err("模型响应超过 4 MB".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok((
        response.status().as_u16(),
        String::from_utf8(bytes).map_err(|_| "接口响应编码异常")?,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Read, Write},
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
            assert!(headers
                .to_ascii_lowercase()
                .contains("authorization: bearer local-test"));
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
            tauri::async_runtime::block_on(post_model(
                format!("http://{addr}/gateway/v1/chat/completions"),
                headers,
                serde_json::json!({"prompt": "中\n文 \"test\""})
            ))
            .unwrap(),
            (401, "{}".into())
        );
        handle.join().unwrap();
    }
}
