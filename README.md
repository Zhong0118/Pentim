# Pentim · 叠迹

一个面向 macOS 的轻量文件与多版本比较工作台。

## 当前进度

- **桌面端骨架**：Tauri 2 + React 19 + TypeScript + Rust，启用 macOS 原生标题栏与原生多标签窗口（`⌘T` / 方案 1，单窗口专注一组比较）。
- **设计系统**：A+B 融合方向（macOS 原生实用外壳 + 微暖纸面阅读），浅色 / 深色全令牌驱动，详见 [DESIGN.md](./DESIGN.md) 与 [prototype/index.html](./prototype/index.html)。
- **已接通能力**：
  - 本地文件选择、拖拽读取、剪贴板粘贴（`⌘V`）及文件头/扩展名格式自动识别与跨类型拦截
  - 文本 / Markdown / 代码实时 diff（`diff` 引擎）：支持 **并排对照**、**合并校对**、**3–5 版本总览矩阵**（行内同显红删与绿增、矩阵格直达并排、保留总览滚动位置、方向敏感的审阅标记）
  - 图片自动识别对比：**并排**、**可拖动卷帘**、**Canvas 像素差异高亮与占比**
  - Base UI 无头交互组件（版本下拉菜单、偏好设置弹窗、开关、分段视图）与浅/深色切换
- **后续里程碑**：
  - 接入 Word（`mammoth`）、PDF（`pdfjs-dist`）、Excel（`xlsx`）专用解析与对照视角
  - 接通 Rust 侧直连模型 API（Claude / OpenAI 兼容 / 本地 Ollama）与钥匙串安全存储
  - 大文件/代码视图按需接入 `@codemirror/merge` 与 Rust `similar`

## 开发命令

```bash
pnpm install
pnpm dev          # 仅启动前端预览（http://localhost:1420）
pnpm tauri dev    # 启动 macOS 桌面应用
pnpm build        # TypeScript 类型检查 + Vite 生产构建
pnpm tauri build  # 打包 macOS .app / .dmg
```
