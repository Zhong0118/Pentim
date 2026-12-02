# Pentim · 叠迹

一个面向 macOS 的轻量文件与多版本比较工作台。

## 当前进度

- **桌面端骨架**：Tauri 2 + React 19 + TypeScript + Rust，启用 macOS 原生标题栏与原生多标签窗口（`⌘T` / 方案 1，单窗口专注一组比较）。
- **设计系统**：A+B 融合方向（macOS 原生实用外壳 + 微暖纸面阅读），浅色 / 深色全令牌驱动，详见 [DESIGN.md](./DESIGN.md) 与 [prototype/index.html](./prototype/index.html)。
- **已接通能力**：
  - 本地文件选择、拖拽读取、剪贴板粘贴（`⌘V`）及文件头/扩展名格式自动识别与跨类型拦截
  - 文本 / Markdown / 代码实时 diff（`diff` 引擎）：支持 **并排对照**、**合并校对**、**3–5 版本总览矩阵**（行内同显红删与绿增、矩阵格直达并排、保留总览滚动位置、方向敏感的审阅标记）
  - 图片自动识别对比：**并排**、**可拖动卷帘**、**Canvas 像素差异高亮与占比**
  - Word（`.docx`）在本机用 Mammoth 提取正文，复用两版并排、合并校对、3–5 版总览和审阅标记。旧版 `.doc` 需要先另存为 `.docx`。
  - PowerPoint（`.pptx`）用 [pptx-ts](https://github.com/shbernal/pptx-ts) 在本机按放映顺序提取正文。可从 2–5 个版本中任选两版，逐页查看正文修改、增删页与调序，标记认可或存疑并复制摘要。图片、排版与演讲者备注不参与正文比较。旧版 `.ppt` 需先另存为 `.pptx`。
  - Excel（`.xlsx`、`.xls`）用 [SheetJS CE](https://docs.sheetjs.com/) 在本机读取。任选两版，按工作表查看单元格地址、原值和新值，可审阅、标记并复制摘要。按同名表和列地址配对，插行后尽量对齐原行；公式比较表达式，忽略计算缓存和外观样式。
  - PDF 用 [Mozilla PDF.js](https://mozilla.github.io/pdf.js/) 逐页提取文字，用 [Tesseract.js](https://github.com/naptha/tesseract.js) 在本机识别扫描正文，内置简体中文和英文模型。整页扫描支持全文识别。混合页保留原生文字，按位置补入大幅扫描图和正文小图中的文字，包括短数字、日期和带边框的标签。小图根据笔画分布筛选，常见图标会跳过。可任选两版查看增删页、正文高亮和审阅摘要。扫描区域为空或识别失败时，页面保留已提取的文字并提示核对。扫描清晰度、复杂分栏与跨页重排会影响识别和配对。
  - Base UI 无头交互组件（版本下拉菜单、偏好设置弹窗、开关、分段视图）与浅/深色切换
  - 首页按文本、文档、图片、Excel 与文件夹分别暂存版本。文件夹递归按相对路径和实际字节对比，支持进入文件级核对。
  - PDF 在原页覆盖差异行。Word 通过 docx-preview 对照排版，PPT 用 @office-kit/pptx-preview 绘制配对幻灯片。PDF 与 PPT 可用页面像素模式核对版式和图片；桌面版可用系统快速查看打开磁盘原件。Excel 支持按内容对齐或严格按行号比较。
  - 偏好设置内可填写 OpenAI 兼容中转地址、模型名和密钥，支持测试连接、Claude 和 Ollama。测试发送探测消息，手动解读发送选中改动。
- **后续里程碑**：
  - 模型密钥的 macOS 钥匙串存储
  - 大文件/代码视图按需接入 `@codemirror/merge` 与 Rust `similar`

## 开发命令

开发环境使用 Node.js 24 或更高版本。

```bash
pnpm install
pnpm dev          # 仅启动前端预览（http://localhost:1420）
pnpm tauri dev    # 启动 macOS 桌面应用
pnpm build        # TypeScript 类型检查 + Vite 生产构建
pnpm tauri build  # 打包 macOS .app / .dmg
```
