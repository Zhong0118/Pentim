# Pentim 初版发布前审查与执行单

2026-12-03 初审结论为 **NEEDS_CHANGES**。2026-12-04 完成三轮修补与第四轮验收，源码达到本次交付条件。分发签名情况见文末[第四轮验收记录](#第四轮验收记录)。

审查基线为 `origin/main` 的 `f7cd637`、本地 `main` 的 `488155c` 和当时的工作区。5 个领先提交包含格式引擎快照、路线图及 M1–M3。M4 还包含 16 个未跟踪文件。各阶段已实现功能见 [路线图进度表](./ROADMAP.md#初版进度)。

## 审查发现与本次取舍

| 本次处理 | 证据与用户影响 |
| --- | --- |
| 第一轮 · 多版本锚定 | 在同一锚点，B 插入「审核、付款」，C 插入「付款、审核、审核」。总览按单行文本去重，实际交给 AI 的 B、C 摘录都变成「审核、付款」，导出也丢失了顺序与重复项。现有并排跳转还依赖新增行文字。[总览分组](./src/lib/comparison/overview.ts) · [汇总输入](./src/lib/disagreement.ts) · [跳转](./src/workspace/useComparison.ts) |
| 第一轮 · 人工判断数 | 同一页的两条明细可以共用一次「认可」。导出进度按审阅键计数，复制摘要却按明细数写「认可（2）」。[报告计数](./src/lib/report.ts) · [复制摘要](./src/workspace/useReview.ts) |
| 第二轮 · 不支持的文件 | 两份内容不同的单字节 `.bin` 在目录中显示「修改」，钻入后都被解码为替换字符 `�`，结果显示零处改动。用户需要看到文件名、原因，以及可返回或重新选择的弹窗。[文件读取](./src/lib/fileIO.ts) · [目录钻入](./src/components/import/FolderCompare.tsx) |
| 第二轮 · 导入上限 | 模拟一次拖入 6 份文件，6 次原生内容读取全部发生后才报告上限。扫描 PDF 还会先进入解析和 OCR。[导入入口](./src/workspace/useVersionImport.ts) · [槽位与原生读取](./src/lib/importSources.ts) |
| 第三轮 · 缓存写满 | 磁盘已有旧缓存且新结果始终写不进去时，同一会话两次解读相同摘录，模拟服务实际收到两次请求。读取旧磁盘快照遮住了新内存结果。[解读缓存](./src/lib/aiCache.ts) |
| 第三轮 · 预设与密钥 | 修改中转主机后点「测试连接」，代码会把该预设的旧密钥带到新主机。另用模拟钥匙串拒绝迁移后重启，出现 `hasKey: true`、钥匙串实际为空。用户接受丢失的密钥重新填写。现有 Rust 往返测试用合成账户，但默认写入系统钥匙串。[预设面板](./src/components/ModelPresetPanel.tsx) · [迁移](./src/lib/presetStorage.ts) · [钥匙串测试](./src-tauri/src/secrets.rs) |
| 接受现状 · 本机文件权限 | 原生命令按进程权限读路径，Tauri 打开与保存对话框共享文件范围。本版沿用 macOS 文件权限、选择器与保存确认。[原生文件入口](./src-tauri/src/files.rs) · [桌面权限](./src-tauri/capabilities/default.json) |
| 接受现状 · macOS 分发签名 | 上次检查中，现有 arm64 DMG 的 `hdiutil verify` 通过，现有 `.app` 的严格签名校验与 Gatekeeper 评估均失败。此次源码推送接受用户手动确认打开应用，Developer ID 签名和公证留待分发方式变化时处理。[打包配置](./src-tauri/tauri.conf.json) |

本次复核运行了 M1、双稿差异、M3 红线／工作流／报告、AI 缓存和 M4 AI／预设共 8 个测试文件，**54 项通过**。上述缺陷来自额外的合成用例或源码检查。双主题脚本和桌面产物已存在，修补后的整套测试、界面回归及打包结果由第四轮记录。

另有一处设计与路线图的口径差异。M2 要求的 PDF 文字来源标识与「重跑 OCR」已有入口。设计稿另提到扫描 OCR 启停开关，当前扫描识别自动触发，尚无单独开关。这项留作后续产品决定。[设计规范](./DESIGN.md) · [PDF 导入](./src/lib/formats/pdf.ts) · [页面操作](./src/components/PageDiffView.tsx)

## 分轮交给主 agent 的指令

每次复制一段，等该轮列出改动和验证结果再发下一段。沿用当前主工作区已有的 M4 文件。前三轮只跑关联快测，推送集中在第四轮。

### 第一轮 · 多版本锚定与摘要

> 执行 RELEASE_REVIEW.md 第一轮。先用三稿复现：A 有起止两行，B 在中间插入「审核、付款」，C 在同处插入「付款、审核、审核」。保留每个版本新增块的原始行序、重复次数和源行位置，仅合并内容与顺序都相同的块。让总览、AI 分歧摘录、Markdown/HTML 报告共用这份数据。点击汇总引用应返回正确的总览锚点，从总览进入并排应落在所选版本对应的新增块。覆盖文首插入、另一位置也有同样文字、切换基准版本。复制摘要按唯一审阅键统计「认可／存疑」，保留每条明细。用合成数据，运行下面的快测并汇报结果。

```sh
node --experimental-strip-types --test tests/diffEngine.test.mjs tests/m4-ai.test.mjs tests/m3-report.test.mjs
```

### 第二轮 · 导入前检查与不支持文件弹窗

> 执行 RELEASE_REVIEW.md 第二轮。在选择、拖入、粘贴文件或追加版本时，根据当前 A/B 槽位、追加或替换动作、已排队的导入计算可用范围。文件最多 5 份，文件夹按 2 份比较。必要时先探测路径类型，超额应在读取文件内容、递归列目录或启动 OCR 前返回。验证一次选 6 份、已有 4 份再追加 2 份、在已有的替换入口用 1 份替换 1 份。对无法可靠当作正文或受支持格式读取的文件，复用现有弹窗样式提示文件名和原因。关闭后保留原槽位、已打开的比较或目录位置。覆盖首页与目录钻入，保留无扩展名的有效纯文本。范围仅含识别与提示，沿用现有格式引擎和 macOS 权限。用读取次数和弹窗行为验收。

```sh
node --experimental-strip-types --test tests/m1.test.mjs tests/importModes.test.mjs tests/crossFormat.test.mjs
```

### 第三轮 · 缓存与预设的最小修补

> 执行 RELEASE_REVIEW.md 第三轮。保留现有 200 条缓存。磁盘写满时，本次解读留在当前会话，重新打开该文稿或导出仍可取到。用户显式清空后恢复为空，并保留跨窗口清空和在途请求的既有行为。用有旧快照、持续写失败的模拟存储证明普通重复解读只发一次。编辑预设时，若协议、主机或端口构成的 origin 改变，连接测试和保存后的请求只使用为新地址明确填写的密钥。同源改路径仍可沿用旧密钥。钥匙串无法迁移或密钥已丢时按「未保存，可重新填写」处理，普通比较和偏好设置可继续使用。密钥仍只交给现有钥匙串保存。默认测试使用合成数据，把真实钥匙串往返留给显式运行。用模拟请求验证凭据行为。

```sh
node --experimental-strip-types --test tests/aiCache.test.mjs tests/m4-presets.test.mjs tests/m4-ai.test.mjs tests/m3-report.test.mjs
```

### 第四轮 · 整体验收与推送

> 执行 RELEASE_REVIEW.md 第四轮。在前三轮修补后的同一候选上运行下列命令。桌面打包配置会先执行 pnpm build，随后双主题回归使用这次生成的 dist。用合成文稿在本机新包核对一次多稿跳转、不支持文件弹窗和报告导出，核对浅深色下 960×700 和 1280×800 两种窗口尺寸。记录实际结果及仍需用户手动确认的 macOS 打开方式。若有影响已约定功能的失败，修复并复验。通过后更新 ROADMAP.md 的进度，检查 git status，纳入属于初版的 M4 新文件、测试及本次文档。按功能提交并正常推送 origin/main，核对远端提交与本地 HEAD 一致。本轮交付到源码推送为止。

```sh
pnpm test
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri build --bundles app,dmg
pnpm test:e2e
```

使用本机 Chrome 的环境可将最后一条换为 `PENTIM_BROWSER_CHANNEL=chrome pnpm test:e2e`。桌面打包命令、输出位置及浏览器依赖见 [README](./README.md)。

## 第四轮验收记录

2026-12-04，在 Apple Silicon、macOS 27.0.1 上验收 Pentim 0.1.0。

| 检查 | 实测结果 |
| --- | --- |
| 前端与 Rust | `pnpm test` 118/118 通过。`cargo check` 通过。Rust 测试 5 项通过，1 项真实登录钥匙串往返按约定默认跳过 |
| 双窗口、模拟模型 | A 同时发出前两条请求时，B 首次写入普通解读，A 随后完成 4/4。独立用例中 B 首次显式清空，A 停止后续派发，旧回复未回填 |
| 桌面打包 | `pnpm tauri build --bundles app,dmg` 通过。arm64 应用 22.63 MiB，DMG 17.17 MiB。首屏主 JS 365.42 kB（gzip 123.79 kB），较大的按需加载块仍有体积提示 |
| 浏览器 | 打包产出的 `dist` 通过 Chrome 端到端测试，运行器共报告 6 项通过（含父测试）。960×700、1280×800 均覆盖浅色和深色，审阅侧栏 296 px，顶栏 48 px，页面无横向溢出。抽测文本最低对比度 4.64:1 |
| 本机新包 | 通过系统文件选择器放入 A/B/C 三稿，从总览点 C 跳到 A→C 新增第 2–4 行。追加单字节二进制文件时弹窗显示文件名和原因，关闭后仍在同一处改动。通过系统保存对话框导出的 HTML 中，B 第 2–3 行是「审核、付款」，C 第 2–4 行是「付款、审核、审核」。原生总览在上述四种尺寸与主题组合均已实拍核对 |

`hdiutil verify` 验证 DMG 校验和通过。此候选的应用包严格签名检查和 Gatekeeper 评估均未通过，Developer ID 签名与公证留待后续分发。若 macOS 拦截下载的副本，确认来源后先尝试打开，再到「系统设置 → 隐私与安全性」为该应用选择「仍要打开」。[Apple 官方说明](https://support.apple.com/en-us/102445)

## 0.1.1 发布验收

2026-12-04，在 120 段 Word 稿件中插入 36 段，并在一个带手动换行的段落内放入两处独立改字。在 WebKit 和 Chromium 中点击两份原件的字词，右栏分别定位到对应的修改；再次点击会把已滚出视野的同一条带回。点右栏可跳回原文，阅读和点击未修改的文字都能保留右栏选中项。系统 WKWebView 另用合成文件核对了同类导入、原件定位与 PPT 删页。[原件回归](./tests/browser/document-original.mjs) · [PPT 配对用例](./tests/slides.test.mjs)

前端构建、122 项单元测试与 10 项浏览器端到端测试通过。Rust 检查和 5 项测试通过，登录钥匙串集成测试按默认设置跳过。模型调用使用模拟服务。

官网分发的 Pentim 0.1.1 为 Apple Silicon 构建，应用标识为 `com.pentim.app`。只读挂载 DMG 后核对了版本、arm64 架构、应用程序目录快捷方式及可执行文件。磁盘校验和与包内应用的严格 ad-hoc 签名校验通过。此版本尚未做 Developer ID 签名和 Apple 公证。[官网下载与校验文件](https://www.moclab.top/pentim/)

DMG 大小为 17,872,974 字节，SHA-256 为 `bf0698022487911eed4ffe8cc60318f0bb497fb35f07b1a33a8426449613a3b4`。

## 0.1.2 发布验收

2026-12-05，130 项前端单测与 16 项端到端测试通过。三版巡展样稿与同稿副本重新导出 14 份 HTML，37 项检查通过，覆盖 PDF 页码配对、Excel 同一订单的不同批次，以及换稿后的工作表和单元格定位。

正式安装包内为 `com.pentim.app` 的 Pentim 0.1.2，架构为 arm64。只读挂载后通过应用签名完整性与磁盘映像校验。官网下载页、项目文章和工具目录已更新，从公网下载的 DMG 与正式构建逐字节相同。下载大小为 17,886,664 字节，SHA-256 为 `84c5eccb951fc8d703872ada7ded06f216ba4e5e494b80e7f4b43fcc0dd35650`。[官网安装包](https://www.moclab.top/pentim/downloads/Pentim-0.1.2-arm64.dmg) · [校验文件](https://www.moclab.top/pentim/downloads/Pentim-0.1.2-arm64.dmg.sha256)
