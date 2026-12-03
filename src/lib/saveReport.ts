import { isTauriRuntime } from './fileIO.ts';
import { renderHtml, renderMarkdown, type ReviewReport, type ReportFormat } from './report.ts';

export async function saveReport(report: ReviewReport, format: ReportFormat) {
  const filename = report.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 90) + '.' + format;
  const style = getComputedStyle(document.documentElement);
  const palette = ['surface', 'text', 'border', 'del-bg', 'add-bg', 'add-ink', 'del-ink']
    .map((k) => '--' + k + ':' + style.getPropertyValue('--' + k).trim())
    .join(';');
  const content = format === 'md' ? renderMarkdown(report) : renderHtml(report, palette);
  if (isTauriRuntime()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({
      defaultPath: filename,
      filters: [{ name: format === 'md' ? 'Markdown' : 'HTML', extensions: [format] }],
    });
    if (!path) return false;
    const { writeTextFile } = await import('@tauri-apps/plugin-fs');
    await writeTextFile(path, content);
  } else {
    const url = URL.createObjectURL(
      new Blob([content], { type: (format === 'md' ? 'text/markdown' : 'text/html') + ';charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return true;
}
