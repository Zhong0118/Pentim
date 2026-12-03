import type { ReviewMark } from '../types/pentim';

export type ReportFormat = 'md' | 'html';
export interface ReportItem {
  key: string;
  location: string;
  before: string;
  after: string;
  mark?: ReviewMark;
  structural?: boolean;
  note?: string;
}
export interface ReviewReport {
  title: string;
  date: string;
  files: string[];
  view: string;
  items: ReportItem[];
}

const verdict = (mark?: ReviewMark) => (mark === 'ok' ? '认可' : mark === 'doubt' ? '存疑' : '未判断');
export function progress(items: ReportItem[]) {
  const units = new Map(items.filter((i) => !i.structural).map((i) => [i.key, i.mark]));
  const marks = [...units.values()];
  const ok = marks.filter((m) => m === 'ok').length,
    doubt = marks.filter((m) => m === 'doubt').length;
  return `已判断 ${ok + doubt} / ${marks.length} · 认可 ${ok} · 存疑 ${doubt} · 未判断 ${marks.length - ok - doubt}`;
}

const html = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const md = (text: string) => html(text.replace(/\s+/gu, ' ')).replace(/[\\`*_[\]~|#>]/g, '\\$&');
const decision = (i: ReportItem) => (i.structural ? '结构变更' : '人工结论 · ' + verdict(i.mark));
function fenced(text: string) {
  let length = 3;
  for (const run of text.matchAll(/`+/g)) length = Math.max(length, run[0].length + 1);
  const fence = '`'.repeat(length);
  return fence + '\n' + text + '\n' + fence;
}

export function renderMarkdown(report: ReviewReport) {
  const out = [
    '# ' + md(report.title),
    '',
    md(report.date) + ' · ' + md(report.view),
    '',
    ...report.files.map((f) => '- ' + md(f)),
    '',
    progress(report.items),
  ];
  for (const item of report.items) {
    out.push(
      '',
      '## ' + md(item.location),
      '',
      decision(item),
      '',
      '原文',
      '',
      fenced(item.before),
      '',
      '修订',
      '',
      fenced(item.after),
    );
    if (item.note) out.push('', 'AI 解读（已缓存 · 仅供参考）', '', fenced(item.note));
  }
  return out.join('\n') + '\n';
}

export function renderHtml(report: ReviewReport, palette = '') {
  const items = report.items
    .map(
      (i) =>
        '<section><h2>' +
        html(i.location) +
        '</h2><p>' +
        decision(i) +
        '</p><h3>原文</h3><pre class="before">' +
        html(i.before) +
        '</pre><h3>修订</h3><pre class="after">' +
        html(i.after) +
        '</pre>' +
        (i.note ? '<h3>AI 解读（已缓存 · 仅供参考）</h3><pre>' + html(i.note) + '</pre>' : '') +
        '</section>',
    )
    .join('\n');
  // Only native computed RGB/hex token values are permitted in the standalone stylesheet.
  const colors = palette
    .split(';')
    .filter((d) =>
      /^--(?:surface|text|border|del-bg|add-bg|add-ink|del-ink):(?:#[a-f\d]{3,8}|rgba?\([\d.,%\s/]+\))$/i.test(d),
    )
    .join(';');
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
    html(report.title) +
    '</title><style>:root{' +
    colors +
    '}body{background:var(--surface,Canvas);color:var(--text,CanvasText);max-width:760px;margin:2rem auto;padding:0 1rem;font:1rem/1.6 system-ui;overflow-wrap:anywhere}section{border-top:1px solid var(--border,CanvasText);margin-top:2rem}h2{font-size:1.2rem}h3{font-size:1rem}pre{font:inherit;white-space:pre-wrap;padding:.6em}.before{background:var(--del-bg);color:var(--del-ink)}.after{background:var(--add-bg);color:var(--add-ink)}</style></head><body><h1>' +
    html(report.title) +
    '</h1><p>' +
    html(report.date) +
    ' · ' +
    html(report.view) +
    '</p><ul>' +
    report.files.map((f) => '<li>' + html(f) + '</li>').join('') +
    '</ul><p>' +
    html(progress(report.items)) +
    '</p>' +
    items +
    '</body></html>'
  );
}
