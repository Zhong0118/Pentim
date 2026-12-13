# Pentim · 叠迹

Pentim 是面向 macOS 和 Windows 的本地文件比较与审阅工作台。放入两份文件即可对照，放入三至五份文本可比较各份改稿相对同一基准的分歧。文件读取、正文提取、OCR 和差异计算都在本机完成。

[下载 Mac 版（Apple Silicon）](https://pentim.moclab.top/downloads/latest.dmg) · [下载 Windows 版（x64）](https://pentim.moclab.top/downloads/latest.exe) · [安装与校验说明](https://pentim.moclab.top/#install)

## 比较与审阅

| 内容 | 可用视角与操作 |
| --- | --- |
| 文本、Markdown、代码、剪贴板 | 并排、合并校对、多版本总览；格内标出删增，可从总览跳到两版对应行。支持忽略空白、忽略大小写、只看改动行与同步滚动 |
| Word、PDF | 原件对照、单栏合稿红线、纯文本。PDF 可逐页核对视觉差异，显示原生文字层与本机 OCR 来源，支持手动重跑 |
| PowerPoint | 逐页看正文改动、增删与调序，核对幻灯片原件或页面像素 |
| Excel、CSV、TSV | 按工作表比较二维单元格。智能表格对齐调序行，也可切换绝对行号或纯文本 |
| 图片 | 并排、卷帘、像素差异与变化占比 |
| 文件夹 | 按相对路径递归比较文件内容，从目录清单进入文件对照 |

Word 与 PowerPoint 支持 `.docx`、`.pptx`，旧格式需先另存。Excel 支持 `.xlsx` 与 `.xls`。当前工作区只接受同类文件。Word、PDF、PPT 各自成组，Excel 和 CSV/TSV 可以互比；Markdown、JSON 和各语言代码分别与同类文本比较。扫描 PDF 随应用提供中英文识别资源，支持整页扫描、混合页与正文小图。

### 快速查看原件

导入一份文件后点眼睛图标，或在比较工作区按空格。独立窗口显示导入时的快照，切换原件不会重置工作区的审阅位置。用方向键 ← → 对照版本，用 + / − 缩放，按 0 复位，按 Esc 返回。PDF 和 PPT 可用 Page Up / Page Down 翻页。Excel 可切换工作表，每页最多 200 个有内容的行，宽表可切换列范围。

预览在本机运行，无需安装 Office。Word 使用 docx-preview，PDF 使用 PDF.js，PPT 使用 Office Kit，表格使用 SheetJS 提取的单元格数据。Office 字体、复杂排版和图形可能与原软件有差异。表格预览展示数据，不还原图表和打印布局。

### 审阅变更

点 Word 原件中的改动，右栏会翻到对应条目。点右栏条目可以回到原文，滚动阅读会保留右栏选中项。右栏可逐处标记「认可」或「存疑」。点击顶部的「待审」和「存疑」可循环定位下一处，表格按当前工作表导航。两栏行号不同时，审阅项显示两个版本的对应行号。支持复制摘要，以及导出含定位、删增、人工结论和已缓存 AI 解读的 Markdown 或独立 HTML 报告。首页保留最近 20 组比较；桌面可从原路径重开，浏览器会提示重新选择文件。

### 接着上次的审阅

判断、批注和当前改动自动保存在本机。从「最近比较」重开即可接着审。文本和表格按版本、位置及前后内容匹配，PDF 和 PPT 还会核对文件内容指纹。无法匹配的改动需要重新确认。批注随摘要和审阅报告导出，删除记录时会同时清除相应判断和批注。

点击右栏底部「关键数据」，可按金额、日期、百分比、单位或数字筛选，再点结果定位到原文。表格按当前工作表筛选，PDF 和 PPT 按页核对提取到的文字。该功能使用本地规则，复杂格式和扫描件请核对原件。

### 跟踪文件和版本时间线

在桌面端选择一份文件，点击「跟踪这份文件的修改」。A 保留起点，B 在切回窗口时读取最新保存的版本。交换左右位置不会改变跟踪对象。切回前连续保存多次，只会记录最后读到的版本。普通比较只刷新磁盘内容，不会额外保存原文件。

在首页或跟踪窗口底部打开「版本时间线」，依次选择两份快照即可比较。快照在本机保存完整原件，每个文件最多 20 版，达到上限时优先保留当前跟踪起点。所有文件合计最多 256 MB，空间不足时会提示清理。清空比较历史会保留快照。可在时间线删除单份快照或清空一份文件的全部快照，删除后依赖它的历史记录无法重开。

桌面端比较两个文件夹时，切回窗口或从文件对照返回目录，清单会递归更新 B 相对 A 的新增、删除和修改。两边文件都未变时复用上次的内容比较结果。若目录被移走或暂时无法读取，保留上次清单，并可点击「重试」。

## AI、缓存与密钥

- 在「偏好设置 → 模型与中转」中新增、命名和切换预设。审阅侧栏可直接切换已保存的预设。各预设分别保存协议、地址、模型、认证方式和密钥。支持 OpenAI 兼容接口、Claude 和本地 Ollama。「测试连接」只发送一条探测消息。
- 「解读这处」发送选中改动的原文与修订。审阅卡在规则差异下显示语义归类、实质影响及可选的核对建议。模型返回普通文本时保留可读原文。内置示例有本地示范解读。
- 「批量语义归类」先在本地统计缓存命中与待发送摘录，确认后每批最多并发两条。相同摘录合并，命中缓存的条目直接显示。取消会停止后续派发，桌面端已到达中转站的请求可能完成。
- 「汇总版本分歧」由用户手动触发，仅发送基准字母、版本字母与改动行摘录。最多均匀抽取 48 处，每处每版最多 240 个字符。点结论中的行号即可回到总览核对。
- 解读与汇总共享本地 200 条 LRU 缓存。散列键区分预设、接口、模型、提示词版本与摘录。折叠可直接重开，「重新解读／重新汇总」才刷新已有结果。可在模型设置中清空缓存。导出只读取本地结果。
- 桌面端按预设 ID 将密钥存入 macOS 钥匙串或 Windows 凭据管理器。升级时会迁移旧配置并清除前端存储中的明文。浏览器预览的密钥只在当前页面内存中保留，刷新后需要重新填写；模型端点需允许浏览器跨域访问。缓存中的解读本身可能包含文稿信息。

## 快捷键

Windows 上用 Ctrl 替代 ⌘，用 Alt 替代 ⌥。在预览窗口中按住 Ctrl 或 ⌘ 滚动可缩放。

| 快捷键 | 操作 |
| --- | --- |
| ⌘O / ⌘V | 打开文件 / 粘贴文本或图片 |
| ⌘N / ⌘T | 开始新比较 / 打开新的比较窗口或标签 |
| ⌘, | 打开偏好设置 |
| ⌘F | 在支持的文本、红线或表格视图中搜索 |
| Enter / ⇧Enter / Esc | 下一个匹配 / 上一个匹配 / 关闭搜索 |
| ⌥↓ / ⌥↑ | 跳到下一处 / 上一处改动 |

## 开发与构建

前端使用 Node.js 24 与 pnpm。桌面端需要 Rust。Mac 需安装 Xcode Command Line Tools，Windows x64 需安装 Visual Studio C++ 构建工具及 WebView2。

```sh
pnpm install
pnpm dev
pnpm tauri dev
pnpm test
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
pnpm tauri build
```

双主题端到端回归使用本地合成文稿与模拟模型响应。先运行 `pnpm build`，再运行 `pnpm exec playwright install chromium webkit` 和 `pnpm test:e2e`。Chromium 测试也可使用本机 Chrome，运行 `PENTIM_BROWSER_CHANNEL=chrome pnpm test:e2e`。设置 `PENTIM_SCREENSHOTS` 为目录可保存实拍。

默认测试使用模拟密钥。需要在 macOS 钥匙串或 Windows 凭据管理器验证真实读写与删除时，可显式运行 `cargo test --manifest-path src-tauri/Cargo.toml keychain_preset_round_trip_and_idempotent_delete -- --ignored`。

Windows 安装包位于 `src-tauri/target/release/bundle/nsis/`。Mac 产物位于 `src-tauri/target/release/bundle/macos/` 和 `src-tauri/target/release/bundle/dmg/`，默认使用当前 Mac 的架构。PDF、OCR、Office 解析与重型比较视图按需加载。项目的视觉约定和阶段验收标准见 [DESIGN.md](./DESIGN.md) 与 [ROADMAP.md](./ROADMAP.md)。

### 应用内更新

两端桌面版均可在首页右下角或「偏好设置 → 外观与更新」点击「检查并更新」。有新版时自动下载并核对签名和版本。Mac 随后完成安装，可以继续工作，或点击「立即重启」。Windows 点击「安装并重启」后运行安装程序。请先保存需要保留的审阅报告。重启会关闭所有比较窗口。更新仅在点击时发起，浏览器预览只提供版本检查和官网下载链接。

已发布的 0.1.3 及更早版本需先手动安装一次含更新器的版本。在 Mac 上请将 Pentim 拖入「应用程序」文件夹后运行。下载失败时可重试，校验失败时不会安装。

Mac 安装包采用 ad-hoc 签名，尚未完成 Apple 公证。Windows 安装包没有 Authenticode 证书，可能显示未知发布者。两端均单独验证应用内更新签名。[官网](https://pentim.moclab.top/) · [下载 DMG](https://pentim.moclab.top/downloads/latest.dmg) · [Mac 校验文件](https://pentim.moclab.top/downloads/latest.dmg.sha256) · [Windows 校验文件](https://pentim.moclab.top/downloads/latest.exe.sha256)

### 发布新版

正式版使用 [Tauri Updater](https://v2.tauri.app/plugin/updater/) 签名。仓库的 Actions secret `TAURI_SIGNING_PRIVATE_KEY` 必须与 `src-tauri/tauri.conf.json` 里的更新公钥配对。目前使用无口令的专用私钥。请离线备份，勿提交私钥或将其放入前端环境变量。更换公钥前需要用原密钥签发过渡版本。更新包签名与 Apple Developer ID 签名、公证相互独立。

1. 更新并提交 `package.json`、`src-tauri/tauri.conf.json` 和 Rust 包的版本号及锁文件。
2. 在发布提交上创建同版本标签 `vX.Y.Z`，再执行 `git push origin vX.Y.Z`。
3. GitHub Actions 分别在 Apple Silicon 与 Windows x64 上测试、打包并校验。两端验证损坏包和签名版本不符均会被拒绝。Mac 在临时目录执行更新，Windows 静默安装 EXE 并在 WebView2 中验证独立预览。DMG、EXE、SHA-256 文件、更新归档、签名及共用的 `pentim-release.json` 清单全部上传后才公开正式版。旧版的固定下载地址继续有效。[查看打包进度](https://github.com/Zhong0118/Pentim/actions/workflows/package-macos.yml) · [正式版本](https://github.com/Zhong0118/Pentim/releases)

也可手动运行 Package desktop。留空 release_tag 时仅生成测试产物。从 main 运行并填入与代码一致的 vX.Y.Z 时，两端验证成功且 main 仍在同一提交后，工作流会创建标签并发布正式版。
