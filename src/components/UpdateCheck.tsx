import { Button } from '@base-ui/react/button';
import { useEffect, useRef, useState } from 'react';
import { version as previewVersion } from '../../package.json';
import { isTauriRuntime } from '../lib/fileIO';
import { compareRelease, downloadPage, publishedVersion } from '../lib/updates';

export function UpdateCheck() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [showLink, setShowLink] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);

  async function check() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setPending(true);
    setMessage('');
    setShowLink(false);
    try {
      const [current, latest] = await Promise.all([
        isTauriRuntime() ? import('@tauri-apps/api/app').then(app => app.getVersion()) : previewVersion,
        publishedVersion(controller.signal),
      ]);
      if (request.current !== controller) return;
      const order = compareRelease(latest, current);
      setMessage(order > 0 ? '发现新版本 ' + latest + '，当前版本 ' + current
        : order < 0 ? '当前版本 ' + current + ' 高于官网正式版 ' + latest
        : '已是最新版本 ' + current);
      setShowLink(order > 0);
    } catch (error) {
      if (request.current !== controller) return;
      setMessage(controller.signal.aborted ? '检查更新超时，请重试'
        : error instanceof TypeError ? '无法连接官网，请检查网络后重试'
        : error instanceof Error ? error.message : '检查失败，请稍后重试');
      setShowLink(true);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setPending(false); }
    }
  }

  return (
    <div className="grid gap-2">
      <div className="setting-row">
        <strong>软件更新</strong>
        <Button className="control-button" disabled={pending} onClick={() => void check()}>
          {pending ? '正在检查…' : '检查更新'}
        </Button>
      </div>
      <p role="status">{message}</p>
      {showLink && <a href={downloadPage} target="_blank" rel="noreferrer" className="w-fit underline" onClick={async event => {
        if (!isTauriRuntime()) return;
        event.preventDefault();
        try {
          const {invoke} = await import('@tauri-apps/api/core');
          await invoke('open_download_page');
        } catch { setMessage('无法打开浏览器，请访问 ' + downloadPage); }
      }}>打开官网下载页</a>}
    </div>
  );
}
