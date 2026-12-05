// Rebuild the self-contained local site with Node 24+ and the desktop app's palette and diff engine.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AlignLeft, ArrowDown, ArrowUp, BookOpenText, Check, ChevronRight, Columns2, Download,
  FileDiff, Files, FileText, Folder, Image as ImageIcon, Layers2, List, Maximize2,
  Monitor, Moon, Rows3, ScanLine, Sheet, SquareSplitHorizontal, Sun, X,
} from 'lucide-react';
import { computePairDiff } from '../src/lib/comparison/pairDiff.ts';
import { documents, otherFiles } from './showcase.mjs';

const here = path => new URL(path, import.meta.url);
const read = path => readFile(here(path), 'utf8');
const dataUrl = async (path, type) => 'data:' + type + ';base64,' + (await readFile(here(path))).toString('base64');
const [template, css, tokens, script, brand, report] = await Promise.all([
  read('page.html'), read('site.css'), read('../src/styles/tokens.css'), read('demo.js'),
  dataUrl('../src-tauri/icons/128x128.png', 'image/png'), dataUrl('assets/sample-report.html', 'text/html'),
]);
const palette = [':root', '[data-theme="dark"]'].map(selector => {
  const start = tokens.indexOf(selector + ' {');
  const end = tokens.indexOf('}', start);
  if (start < 0 || end < 0) throw new Error('Missing theme ' + selector);
  return tokens.slice(start, end + 1);
}).join('\n');

const original = ['交付与验收方案', '交付时间', '最终稿于周五交付。', '验收方式', '双方签字后归档。'];
const variants = ['周四', '下周一'].map((date, index) => {
  const right = [...original];
  right[2] = '最终稿于' + date + '交付。';
  const diff = computePairDiff({id: 'A', lines: original}, {id: index ? 'C' : 'B', lines: right});
  const row = diff.rows.find(row => row.kind === 'm');
  if (!row?.segsA || !row.segsB) throw new Error('Expected a modified line in the example');
  return { before: row.segsA, after: row.segsB, line: row.leftIdx + 1 };
});

const icons = { AlignLeft, ArrowDown, ArrowUp, BookOpenText, Check, ChevronRight, Columns2, Download, FileDiff, Files, FileText, Folder, ImageIcon, Layers2, List, Maximize2, Monitor, Moon, Rows3, ScanLine, Sheet, SquareSplitHorizontal, Sun, X };
const viewIcons = {
  '原件对照':'Columns2', '合稿红线':'FileDiff', '纯文本':'AlignLeft', '页面视觉':'ScanLine', '扫描页 OCR':'ScanLine',
  '卷帘':'SquareSplitHorizontal', '并排':'Columns2', '像素差异':'ScanLine', '总览':'Layers2',
  '合并校对':'Rows3', '智能表格':'Sheet', '按行号':'List', '目录清单':'Folder', '打开文件':'FileText',
};
function icon(name) {
  if (!icons[name]) throw new Error('Unknown icon ' + name);
  return renderToStaticMarkup(createElement(icons[name], {size:20, strokeWidth:1.75, 'aria-hidden':true, focusable:false}));
}
const escapeHtml = text => text.replace(/[&<>"]/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'})[char]);
const viewsOf = family => [...family.views, ...(family.extra ?? [])];
const files = [
  ...[...documents, ...otherFiles].flatMap(family => viewsOf(family).map(([id]) => id)),
  ...documents.map(family => 'sample-' + family.id), 'review-confirm',
];
const photos = Object.fromEntries(await Promise.all(files.map(async id => [id, await dataUrl('assets/' + id + '.webp', 'image/webp')])));

function renderChoice(group, family, active) {
  const {id, name, sample, views, extension} = family;
  const radio = '<input type="radio" name="format-' + group + '" value="' + id + '" aria-label="' + escapeHtml(name) + '" aria-controls="case-' + id + '"' + (active ? ' checked' : '') + '>';
  if (!sample) return '<label class="format-pill">' + radio + '<span>' + icon(family.icon) + escapeHtml(name) + '</span></label>';
  return '<label class="format-card">' + radio + '<span class="sample-cover" aria-hidden="true"><img src="' + photos['sample-' + id] + '" alt=""></span>'
    + '<span class="format-copy"><strong>' + escapeHtml(name) + '</strong><span>' + escapeHtml(sample) + '</span></span>'
    + '<span class="file-spec" aria-hidden="true">' + escapeHtml(extension) + ' / ' + views.length + ' 种视图</span></label>';
}
function renderMode(family, [id, title], active) {
  return '<label class="mode"><input type="radio" name="mode-' + family.id + '" value="' + id + '" aria-controls="shot-' + id + '"' + (active ? ' checked' : '') + '>'
    + '<span>' + icon(viewIcons[title]) + escapeHtml(title) + icon('ChevronRight') + '</span></label>';
}
function renderShot(family, [id, title, caption, alt], active, initiallyVisible) {
  const name = escapeHtml(family.name + ' · ' + title);
  return '<figure id="shot-' + id + '"' + (active ? '' : ' hidden') + '>'
    + '<button type="button" class="enlarge" aria-label="放大' + name + '实拍" data-title="' + name + '">'
    + '<img src="' + photos[id] + '" width="1500" height="938"' + (initiallyVisible ? ' decoding="sync" loading="eager"' : ' decoding="async" loading="lazy"') + ' alt="' + escapeHtml(alt) + '">'
    + '<span>' + icon('Maximize2') + '</span></button><figcaption><b>' + escapeHtml(title) + '</b>' + escapeHtml(caption) + '</figcaption></figure>';
}
function renderCase(family, active) {
  const {id, name, title, description, views, extra} = family;
  return '<article id="case-' + id + '" class="case-layout" aria-labelledby="title-' + id + '"' + (active ? '' : ' hidden') + '>'
    + '<div class="case-lead"><h3 id="title-' + id + '">' + escapeHtml(title) + '</h3><p>' + escapeHtml(description) + '</p></div>'
    + '<fieldset class="modes" aria-label="' + escapeHtml(name) + '实拍选择">'
    + views.map((view, i) => renderMode(family, view, i === 0)).join('')
    + (extra ? '<span class="extra-label">扫描件示例</span>' + extra.map(view => renderMode(family, view, false)).join('') : '')
    + '</fieldset><div class="gallery">' + viewsOf(family).map((view, i) => renderShot(family, view, i === 0, active && i === 0)).join('') + '</div></article>';
}
function renderCollection(group, families) {
  const label = group === 'documents' ? '选择文档格式' : '选择其他文件格式';
  return '<fieldset class="format-picker ' + group + '" aria-label="' + label + '">'
    + families.map((family, i) => renderChoice(group, family, i === 0)).join('') + '</fieldset>'
    + families.map((family, i) => renderCase(family, i === 0)).join('')
    + '<span class="sr-only selection-status" role="status"></span>';
}

// The hosted template is filled from the latest complete release at request time.
const hosted = process.argv.includes('--release-template');
const publishedVersion = hosted ? '{{publishedVersion}}' : JSON.parse(await read('../package.json')).version;
const values = { publishedVersion, palette, css, script, brand, report, confirmation:photos['review-confirm'], variants:JSON.stringify(variants),
  documents:renderCollection('documents', documents), others:renderCollection('others', otherFiles) };
const html = template.replaceAll(/\{\{([\w:]+)\}\}/g, (_, key) => {
  if (key.startsWith('icon:')) return icon(key.slice(5));
  if (!(key in values)) throw new Error('Unknown site token ' + key);
  return values[key];
});
await mkdir(here('dist/'), {recursive:true});
const output = hosted ? 'dist/release-template.html' : 'dist/index.html';
await writeFile(here(output), html);
console.log('Built site/' + output + ' with ' + (files.length - documents.length - 1) + ' workbench captures');
