import type { DocumentVersion, RecentPreset } from '../types/pentim';

const splitLines = (raw: string) => raw.replace(/^\n|\n$/g, '').split('\n');

const SAMPLE_TEXTS = {
  v1: splitLines(`
# Pentim 产品说明

Pentim 是一个给开发者用的文件比较工具。

## 要解决的问题

AI 每次都会给出好几个版本，用户很难看出它到底改了哪里。
把这些版本放在一起，逐处看清变化，是 Pentim 想做好的唯一一件事。

现有的 diff 工具大多只照顾代码，界面也偏复杂。

## 核心功能

- 放入两个文件，左右对照显示差异
- 支持滚动同步
- 保留最近的比较记录，一键重新打开

## 支持的格式

第一版支持 txt、md 和常见代码文件。
比较引擎尽量复用成熟的开源实现，Pentim 专注于呈现与判断。

## 设计原则

1. 内容区保持清楚，工具栏与侧栏保持克制。
2. 新增用绿色，删除用红色。
3. 跳转到差异时直接定位，不做多余的动画。

## 下一步

- 先做命令行版本，再考虑图形界面
- 邀请 5 位常用 AI 写作的用户试用两周
`),
  v2: splitLines(`
# Pentim 产品说明

Pentim 是一个 Mac 上的文件与版本比较工具。

## 要解决的问题

AI 一次会给出好几个版本，不同的 AI 给出的答案也不一样，用户很难看出它们到底改了哪里。
把这些版本放在一起，逐处看清变化，是 Pentim 想做好的唯一一件事。

## 核心功能

- 放入两个文件，左右对照显示差异
- 左右滚动同步，差异之间可以快速跳转
- 选中一处变化，让 AI 解释改动的原因
- 为每处修改标记「认可」或「存疑」
- 保留最近的比较记录，一键重新打开

## 支持的格式

第一版支持纯文本、Markdown 和常见代码文件，Word 与 PDF 在后续版本加入。
比较引擎尽量复用成熟的开源实现，Pentim 专注于呈现与判断。

## 设计原则

1. 内容区保持清楚，工具栏与侧栏保持克制。
2. 新增用绿色，删除用红色，同时配合符号，不只靠颜色区分。
3. 跳转到差异时直接定位，不做多余的动画。

## 下一步

- 先完成界面设计，再接入各格式的比较引擎
- 邀请 5 位常用 AI 写作的用户试用两周
`),
  v3: splitLines(`
# Pentim 产品说明

Pentim 是一个帮你看清版本差异的文件比较工具。

## 要解决的问题

AI 每次都会给出好几个版本，用户很难看出它到底改了哪里。
把这些版本放在一起，逐处看清变化，是 Pentim 想做好的唯一一件事。

现有的 diff 工具大多面向程序员，对文档不够友好。

## 核心功能

- 放入两个文件，左右对照显示差异
- 滚动同步，并能逐处跳转
- 一次比较多个版本，找出它们的共同点与分歧
- 保留最近的比较记录，一键重新打开

## 支持的格式

第一版支持 txt、md 和常见代码文件。
比较引擎尽量复用成熟的开源实现，Pentim 专注于呈现与判断。

## 设计原则

1. 内容区保持清楚，工具栏与侧栏保持克制。
2. 新增用绿色，删除用红色。
3. 跳转到差异时直接定位，不做多余的动画。

## 下一步

- 先做 Mac 版，再考虑 Windows
- 邀请 5 位常用 AI 写作的用户试用两周
`),
  v4: splitLines(`
# Pentim 产品说明

Pentim 是一个 Mac 上的文件与版本比较工具。

## 用户的痛点

AI 常常一次给出好几个版本，用户很难看出它到底改了哪里。
把这些版本放在一起，逐处看清变化，是 Pentim 想做好的唯一一件事。

## 核心功能

- 放入两个文件，左右对照显示差异
- 支持滚动同步
- 选中一处变化，让 AI 解释改动的原因
- 保留最近的比较记录，一键重新打开

## 支持的格式

第一版支持纯文本、Markdown 和常见代码文件。
比较引擎尽量复用成熟的开源实现，Pentim 专注于呈现与判断。

## 设计原则

1. 内容区保持清楚，工具栏与侧栏保持克制。
2. 新增用绿色，删除用红色，并配合 + 与 − 符号。
3. 跳转到差异时直接定位，不做多余的动画。

## 下一步

- 先完成界面设计，再接入比较引擎
- 邀请 5 位常用 AI 写作的用户试用两周
`),
};

export const SAMPLE_VERSIONS: DocumentVersion[] = [
  {
    id: 'sample-v1',
    name: '方案初稿.md',
    source: '示例 · 本地文件',
    sizeBytes: 1218,
    ext: 'md',
    formatLabel: 'Markdown',
    family: 'text',
    lines: SAMPLE_TEXTS.v1,
  },
  {
    id: 'sample-v2',
    name: 'Claude 改写.md',
    source: '示例 · 粘贴自 Claude',
    sizeBytes: 1412,
    ext: 'md',
    formatLabel: 'Markdown',
    family: 'text',
    lines: SAMPLE_TEXTS.v2,
  },
  {
    id: 'sample-v3',
    name: 'GPT 改写.md',
    source: '示例 · 粘贴自 ChatGPT',
    sizeBytes: 1320,
    ext: 'md',
    formatLabel: 'Markdown',
    family: 'text',
    lines: SAMPLE_TEXTS.v3,
  },
  {
    id: 'sample-v4',
    name: 'Gemini 改写.md',
    source: '示例 · 粘贴自 Gemini',
    sizeBytes: 1296,
    ext: 'md',
    formatLabel: 'Markdown',
    family: 'text',
    lines: SAMPLE_TEXTS.v4,
  },
];

export const RECENT_PRESETS: RecentPreset[] = [
  {
    id: 'preset-4ver',
    title: '方案初稿.md 等 4 个版本',
    formatLabel: 'Markdown',
    countLabel: '4 个版本',
    timeLabel: '内置示例',
    versions: SAMPLE_VERSIONS,
  },
  {
    id: 'preset-pair',
    title: '方案初稿.md → Claude 改写.md',
    formatLabel: 'Markdown',
    countLabel: '8 处改动',
    timeLabel: '内置示例',
    versions: [SAMPLE_VERSIONS[0], SAMPLE_VERSIONS[1]],
  },
];

interface BuiltinAiNote {
  needle: string;
  direction: 'v1>v2';
  tag: string;
  reason: string;
  check: string;
}

const BUILTIN_AI_NOTES: BuiltinAiNote[] = [
  {
    needle: '给开发者用的',
    direction: 'v1>v2',
    tag: '范围变化',
    reason: '原文把目标用户限定为开发者，与后文「AI 给出多个版本」的通用写作场景不完全一致；改写后覆盖非代码用户。',
    check: '“Mac 上的”是否需要放进第一句；若以后考虑跨平台，可只保留“文件与版本比较工具”。',
  },
  {
    needle: '不同的 AI 给出的答案',
    direction: 'v1>v2',
    tag: '范围变化',
    reason: '原文仅覆盖单个 AI 的多次输出，改写把多个模型并排对比纳入了要解决的问题。',
    check: '句子变长，可评估是否拆成两句。',
  },
  {
    needle: '现有的 diff 工具大多只照顾代码',
    direction: 'v1>v2',
    tag: '约束删减',
    reason: '原句属于对同类产品的判断且缺少依据，删去后问题陈述更聚焦。',
    check: '同组 C 版本保留并改写了此句；若文稿面向合作方，建议评估是否单独保留同类说明。',
  },
  {
    needle: '差异之间可以快速跳转',
    direction: 'v1>v2',
    tag: '范围变化',
    reason: '长文档只靠滚动容易遗漏改动，跳转能力直接决定逐处审阅效率。',
    check: '跳转快捷键建议在状态栏或帮助菜单里可见。',
  },
  {
    needle: '让 AI 解释改动的原因',
    direction: 'v1>v2',
    tag: '结构调整',
    reason: '补充“看见改动 → 理解改动 → 判断是否接受”的核心审阅闭环。',
    check: '标记功能是否纳入第一版开发里程碑需与排期对齐。',
  },
  {
    needle: 'Word 与 PDF 在后续版本加入',
    direction: 'v1>v2',
    tag: '措辞润色',
    reason: '中文格式称呼对非技术用户更直观，提前标注后续格式能稳定预期。',
    check: '对外说明前先确认各格式开源引擎的选型与排期。',
  },
  {
    needle: '不只靠颜色区分',
    direction: 'v1>v2',
    tag: '口径收紧',
    reason: '色弱用户不能只靠红绿分辨增删，配合符号与实色删除线满足基础可访问性。',
    check: '改动成立，建议保留。',
  },
  {
    needle: '再接入各格式的比较引擎',
    direction: 'v1>v2',
    tag: '结构调整',
    reason: '与当前先定设计规范和前端骨架、再逐步接入各格式引擎的实施顺序一致。',
    check: '属于路线调整而非措辞润色，需由负责人本人确认。',
  },
];

export function lookupSampleAiNote(
  leftId: string,
  rightId: string,
  combinedText: string,
): { tag: string; reason: string; check: string } | null {
  if (leftId !== 'sample-v1' || rightId !== 'sample-v2') return null;
  const hit = BUILTIN_AI_NOTES.find((item) => combinedText.includes(item.needle));
  return hit ? { tag: hit.tag, reason: hit.reason, check: hit.check } : null;
}
