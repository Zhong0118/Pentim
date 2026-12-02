# Pentim · 叠迹 — 开发约定

- 界面视觉、品牌资产、语义令牌、布局骨架与交互规范统一以根目录 [DESIGN.md](./DESIGN.md) 为准；阶段拆分、执行边界与验收标准见 [ROADMAP.md](./ROADMAP.md)；基础视觉样式与浅/深色令牌基准见 [prototype/index.html](./prototype/index.html) 与 [src/styles/tokens.css](./src/styles/tokens.css)。
- **禁止未经用户确认修改 `DESIGN.md` 中的用户确认条款**；每次仅按当前指定里程碑推进，不破坏既有跨格式解析引擎与测试。
- 新增页面或组件必须复用 `src/styles/tokens.css` 的 CSS 变量，禁止在组件内写死浅色或深色色值；交互原语优先使用 `@base-ui/react`，图标统一用 `lucide-react`（线宽 `1.75`）。
- 常用校验命令：
  - 前端单元测试：`pnpm test`
  - 前端类型检查与构建：`pnpm build`
  - Rust / Tauri 检查与测试：`cargo check --manifest-path src-tauri/Cargo.toml` 与 `cargo test --manifest-path src-tauri/Cargo.toml`
  - 桌面端运行：`pnpm tauri dev`
