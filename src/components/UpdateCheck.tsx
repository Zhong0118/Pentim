import { windows } from '../lib/platform';
import { Button } from '@base-ui/react/button';
import { useRef, useState } from 'react';
import { Download, RotateCw } from 'lucide-react';
import { version } from '../../package.json';
import { isTauriRuntime } from '../lib/fileIO';
import { formatBytes } from '../lib/format';
import { compareRelease, downloadPage, publishedVersion } from '../lib/updates';

type Progress = { phase: 'download'; version: string; bytes: number; total?: number }
  | { phase: 'verify' | 'install'; version: string };
type Status = { message: string; busy?: boolean; link?: boolean; installed?: boolean; progress?: Progress };

// Keep downloads alive when a settings tab or the whole dialog closes.
export function useUpdater() {
  const [status, setStatus] = useState<Status>({ message: '' });
  const pending = useRef(false);
  const desktop = isTauriRuntime();

  async function checkWebsite() {
    const latest = await publishedVersion(AbortSignal.timeout(10000));
    const order = compareRelease(latest, version);
    return { message: order > 0 ? '发现新版本 ' + latest + '，当前版本 ' + version
      : order < 0 ? '当前版本 ' + version + ' 高于官网正式版 ' + latest
      : '已是最新版本 ' + version, link: order > 0 };
  }

  async function check() {
    if (pending.current) return;
    pending.current = true;
    setStatus({ busy: true, message: '正在检查更新…' });
    try {
      if (!desktop) return setStatus(await checkWebsite());
      const { Channel, invoke } = await import('@tauri-apps/api/core');
      const progress = new Channel<Progress>();
      progress.onmessage = event => {
        const amount = event.phase !== 'download' ? '' : event.total ? Math.min(100, Math.floor(event.bytes / event.total * 100)) + '%' : formatBytes(event.bytes);
        const action = event.phase === 'download' ? '正在下载 ' + event.version + ' · ' + amount
          : event.phase === 'verify' ? '正在校验签名…' : '正在安装 ' + event.version + '…';
        setStatus({ busy: true, message: action, progress: event });
      };
      try {
        const next = await invoke<string | null>('update_pentim', { progress });
        setStatus(next ? { installed: true, message: next + (windows
          ? ' 已下载并验签。安装将关闭所有窗口，完成后自动重启。'
          : ' 已安装，下次启动生效。重启会关闭所有窗口，请先导出审阅报告。') }
          : { message: '已是最新版本 ' + version });
      } catch (e) {
        if (e !== 'legacy-manifest') throw e;
        setStatus(await checkWebsite());
      } finally {
        progress.onmessage = () => {};
      }
    } catch (error) {
      setStatus({ message: error instanceof DOMException && error.name === 'TimeoutError' ? '检查更新超时，请重试'
        : error instanceof TypeError ? '无法连接官网，请检查网络后重试'
        : error instanceof Error ? error.message : String(error), link: true });
    } finally {
      pending.current = false;
    }
  }

  async function restart() {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('restart_updated_pentim');
    } catch {
      setStatus({ installed: true, message: windows ? '安装未启动，请重试' : '请手动退出并重新打开 Pentim' });
    }
  }

  async function openPage(event: React.MouseEvent) {
    if (!desktop) return;
    event.preventDefault();
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_download_page');
    } catch {
      setStatus({ message: '无法打开浏览器，请访问 ' + downloadPage, link: true });
    }
  }
  return { desktop, status, check, restart, openPage };
}

export function UpdateCheck({ updater }: { updater: ReturnType<typeof useUpdater> }) {
  const { desktop, status, check, restart, openPage } = updater;
  const { progress, installed, busy } = status;
  const Icon = installed ? RotateCw : Download;
  return (
    <section className="update-check" aria-label="软件更新">
      <div className="setting-row">
        <strong>Pentim {!status.message.includes(version) && <span>{version}</span>}</strong>
        <Button className={installed ? 'action-primary' : 'control-button'} disabled={busy}
          onClick={installed ? restart : check}>
          <Icon size={14} strokeWidth={1.75} />
          {installed ? windows ? '安装并重启' : '立即重启' : busy ? '更新中…' : desktop ? '检查并更新' : '检查更新'}
        </Button>
      </div>
      <p role="status">{status.message || (desktop ? windows ? '有新版时自动下载，确认后安装并重启' : '有新版时自动下载安装，稍后可重启' : '前往官网获取最新桌面版')}</p>
      {progress?.phase === 'download' && <progress aria-label="更新下载进度" value={progress.total ? progress.bytes : undefined} max={progress.total || 1} />}
      {status.link && <a href={downloadPage} target="_blank" rel="noreferrer" className="link-button" onClick={openPage}>打开官网下载页</a>}
    </section>
  );
}
