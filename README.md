# Trilium Quick Search

[English Documentation](./README.en.md)

**Trilium Quick Search**（`trilium-quick-search` `v0.1.2`）是一款面向 **TriliumNext `0.108.0` 及后续版本** 的增强型笔记标题快速搜索插件。基于 Trilium 原生 Script、Widget（`#widget`）、Script Launcher 与 Promoted Attributes 机制构建，提供类原生 Jump to Note 风格的独立快速搜索弹窗，支持中文、英文、拼音全拼、拼音首字母、中英数混合、模糊匹配及多音字搜索。

- **不 fork Trilium，不修改 Trilium 源码，不 Hook 原生搜索组件，不修改数据库结构，不向用户笔记写入任何拼音标签或索引数据。**
- **完全离线运行**：`pinyin-pro` 等依赖全部本地打包，不依赖 CDN 或第三方网络服务。
- **兼容桌面客户端与 Web 客户端**，自动适配亮色、暗色及自定义主题。

---

## 1. 功能特性与兼容版本

- **目标兼容版本**：TriliumNext `0.108.0`（尽可能兼容后续版本）。
- **搜索能力（标题索引）**：
  - 中文标题搜索、英文标题搜索（不区分大小写）
  - 中文拼音全拼搜索（基于 `pinyin-pro`）
  - 中文拼音首字母搜索
  - 中文、拼音、英文、数字混合搜索与多词空格搜索
  - 模糊匹配 / 非连续部分匹配
  - 多音字处理（上下文优先 + 多读音备选，兼容 `ü` / `v` / `u`）
  - 精确字符级匹配高亮
  - 相关性优先排序（精确 > 前缀 > 子串 > 全拼 > 混合/首字母 > 模糊），最近打开时间作为辅助排序权重
- **性能与多线程增量索引**：
  - **前端内联 `Web Worker` 多线程索引与搜索**：首次打开弹窗时懒启动后台线程运行 `pinyin-pro` 建索引与匹配排序，主线程零阻塞、Trilium 启动零拼音字典解析开销；若反代 CSP 限制 `blob:` Worker，自动无缝降级为主线程分片异步模式
  - 监听 Trilium 官方 `entitiesReloadedEvent`，在笔记新增、删除、重命名、移动、同步更新后自动增量更新/刷新索引，标题未变时复用已有拼音缓存
  - 自动适配 `backendScriptingEnabled`：开启后端脚本时单次快照拉取，默认关闭时自动降级为纯前端分批拉取（开箱可用）
  - 正确处理克隆笔记（聚合去重并标注克隆次数）、归档笔记（默认排除，可配置包含并降权标注）与受保护笔记（严格遵循 Trilium Protected Session 访问控制）
- **最近打开列表**：
  - 搜索框为空时展示最近打开笔记（倒序、去重、自动清理已删除笔记）
- **多语言 UI**：自动跟随语言环境，或手动切换简体中文 / English

---

## 2. 安装与启用步骤

### 2.1 导入插件 ZIP

1. 从 GitHub Releases 下载最新发布的 `trilium-quick-search-v0.1.2.zip`（或本地执行 `pnpm run build` 在 `dist/` 目录生成）。
2. 在 Trilium 笔记树中右键任意父节点（例如你的插件或工具目录），选择 **Import into note（导入到笔记）**。
3. 选择 `trilium-quick-search-v0.1.2.zip`。
4. **重要**：在导入弹窗中**取消勾选 `Safe import`（安全导入）**（Trilium 的安全导入会剥离 `#widget` 与脚本执行能力），然后点击 **Import**。

导入后会生成完整的 `Trilium Quick Search` 插件子树，无需手动创建脚本笔记或复制粘贴 JavaScript：

- `Trilium Quick Search`（插件根目录，含版本与稳定标识）
  - `Quick Search Config`（Promoted Attributes 配置笔记）
  - `Quick Search Runtime`（`#widget` 前端运行时与搜索弹窗）
  - `Quick Search Launcher Action`（Script Launcher 触发脚本）
  - `Setup & Upgrade Plugin`（幂等初始化 / 升级 / 清理脚本）
  - `Rebuild Search Index`（手动重建搜索索引脚本）
  - `Clear Recent History`（手动清除最近打开历史脚本）
  - `Quick Search History`（插件独立访问历史数据笔记）

### 2.2 启用并添加快捷入口

1. 导入完成后，直接按 `Ctrl+R`（macOS 为 `Cmd+R`）刷新 Trilium 界面使 `#widget` 生效。
2. **开箱即用（无需开启后端脚本）**：TriliumNext `0.108.0` 默认关闭 `backendScriptingEnabled`，本插件已支持**纯前端模式**自动回退。刷新后未添加快捷入口图标时会自动绑定默认快捷键 `Ctrl+Shift+J`，直接按键即可唤起搜索弹窗。
3. 添加左侧快捷入口栏图标（以下任选一种方式）：
   - **一键添加（推荐，无需开启后端脚本）**：按 `Ctrl+Shift+J` 打开搜索弹窗，点击顶部提示栏中的 **添加到快捷入口栏** 按钮；
   - **运行初始化/升级脚本（需开启 `backendScriptingEnabled`）**：打开 `Trilium Quick Search -> Setup & Upgrade Plugin` 并点击右上角 **Execute（运行）**；
   - **手动配置**：参见下方第 3 节通过 `Configure Launchbar` 手动添加。

---

## 3. 添加到快捷入口栏（Launchbar）

> **重要说明**：在 TriliumNext `0.108.0` 中，**「选项（Options）-> 快捷键（Shortcuts）」只展示 Trilium 内置核心动作，不会显示插件或 Script Launcher**。插件的快捷入口与快捷键统一在 **Configure Launchbar（配置快捷入口栏）** 中管理。

如需手动添加或调整位置：

1. 在左侧快捷入口栏右键（或打开左上角主菜单），选择 **Configure Launchbar（配置快捷入口栏）**。
2. 在 **Visible launchers** 下点击 **Add a script launcher（添加脚本启动器）**。
3. 配置该 Script Launcher：
   - **Title**：`Quick Search`
   - **Icon**：推荐 `bx-search-alt`
   - **Script**：选择 `Quick Search Launcher Action` 笔记
   - **Keyboard shortcut**：设置为 `ctrl+shift+j`（默认不接管原生 `Ctrl+J`；**Web 端 Chrome/Edge 浏览器会优先拦截 `Ctrl+Shift+J` 打开开发者控制台，Web 端建议改为 `alt+k` 或 `ctrl+shift+k`**）

> 一旦检测到快捷入口栏中已存在 Quick Search Script Launcher，插件会自动卸载内置默认快捷键回退绑定，将快捷键控制权完全交由原生 Script Launcher，避免出现两套快捷键配置。

---

## 4. 修改快捷键及其他配置

### 4.1 修改唤起快捷键

为避免维护两套冲突的快捷键配置，**唤起快捷键由 Trilium 原生 Script Launcher 统一管理**：

1. 打开 **Configure Launchbar（配置快捷入口栏）**。
2. 找到 **Quick Search**（Script Launcher），修改其中的 **Keyboard shortcut** 即可立即生效。
3. 默认值为 `Ctrl+Shift+J`，不覆盖 Trilium 原生 `Ctrl+J`（Jump to Note）。

### 4.2 修改插件功能配置

打开 `Trilium Quick Search -> Quick Search Config` 笔记，直接在标题下方的 **Promoted Attributes** 面板修改以下选项（保存后自动热加载，即时生效）：

| 配置项（Attribute） | 默认值 | 说明 |
| --- | --- | --- |
| `enableFullPinyin` | `true` | 启用全拼搜索 |
| `enableInitials` | `true` | 启用首字母搜索 |
| `enableMixedSearch` | `true` | 启用中文/拼音/英文/数字混合搜索 |
| `enableFuzzyMatch` | `true` | 启用模糊匹配 |
| `showRecentNotes` | `true` | 搜索框为空时显示最近打开列表 |
| `showNotePath` | `true` | 显示笔记所属目录路径 |
| `enableHighlight` | `true` | 高亮匹配文字 |
| `maxResults` | `50` | 最大搜索结果数（范围 1–500） |
| `maxRecentNotes` | `30` | 最近打开记录数（范围 1–200） |
| `includeArchived` | `false` | 搜索结果是否包含归档笔记（包含时自动降权并显示标注） |
| `language` | `auto` | 界面语言：`auto` / `zh-CN` / `en` |

### 4.3 手动重建索引与清除历史

可通过以下任一方式触发：

- **弹窗内快捷按钮**：搜索框右侧提供「重建搜索索引（刷新图标）」与「清除最近打开历史（历史图标）」按钮。
- **插件动作脚本**：直接打开并运行 `Rebuild Search Index` 或 `Clear Recent History` 笔记。

---

## 5. 搜索示例与快捷键操作

### 5.1 搜索示例

假设存在标题为 **「微信机器人开发」** 的笔记，以下输入均可命中并高亮对应字符：

- `微信`（中文精确/前缀匹配）
- `weixin`（全拼匹配）
- `wx` / `wxjqr`（首字母匹配）
- `weixin机器人` / `weixinjqr`（混合匹配）
- `weixinjiqiren`（连续全拼匹配）
- `wxkf` / `微开发`（模糊匹配）

同时支持英文不区分大小写（如 `api` / `DESIGN`）、中英数混合（如 `2026年Trilium插件v2` 可输入 `2026ntrilium` / `triliumcj`）及多音字（如 `重庆银行` 可输入 `chongqing` / `zhongqing` / `yinhang` / `yinxing`）。

### 5.2 弹窗内键盘与鼠标操作

| 操作（Windows / Linux） | 操作（macOS） | 功能 |
| --- | --- | --- |
| `↑` / `↓` | `↑` / `↓` | 切换选中结果 |
| `Enter` | `Enter` | 在当前 Tab 打开 |
| `Ctrl+Enter` | `Cmd+Enter`（亦兼容 `Ctrl+Enter`） | 新建 Tab 并切换 |
| `Ctrl+Shift+Enter` | `Cmd+Shift+Enter` | 后台新建 Tab |
| `Esc` | `Esc` | 关闭弹窗并恢复焦点 |
| 鼠标左键 | 鼠标左键 | 在当前 Tab 打开 |
| `Ctrl+鼠标左键` | `Cmd+鼠标左键` | 新建 Tab 并切换 |
| 鼠标中键 | 鼠标中键 | 后台新建 Tab |

> 中文输入法兼容：弹窗已监听 `compositionstart` / `compositionend` 并检查 `isComposing` / `keyCode === 229`，输入法选词按 `Enter` 不会误触发打开笔记。

---

## 6. 升级与卸载

### 6.1 Trilium 导入行为说明与升级步骤

**重要说明**：在 TriliumNext 的 ZIP 导入机制（`services/import/zip.ts`）中，重复导入 ZIP 会通过 `noteIdMap` 生成全新 `noteId`，以新子树形式导入，**不会自动覆盖旧插件目录**。

因此，本插件提供了**幂等升级与去重机制**：

1. 导入新版本 `trilium-quick-search-vX.Y.Z.zip`（同样取消勾选 `Safe import`）。
2. 打开**新版本**目录下的 `Setup & Upgrade Plugin` 并点击 **Execute（运行）**。
   - 自动识别最高版本为生效版本；
   - 自动将旧版本 `Quick Search Config` 中你修改过的配置迁移到新版本（同时保留新增配置项的默认值）；
   - 自动合并并去重 `Quick Search History` 中的最近打开历史；
   - 自动保留你已有的 Script Launcher（含自定义快捷键、图标与位置），仅将其 `~script` 指向新版触发脚本，并删除多余重复 Launcher；
   - 自动移除旧版本 `#widget` 标签并删除旧版本插件副本，避免重复监听与重复配置。
3. 按 `Ctrl+R` / `Cmd+R` 刷新界面完成升级。

> 即使尚未运行升级脚本，运行时也内置了单例版本保护（`window.__triliumQuickSearch`），不会出现重复弹窗或重复全局监听，并会在弹窗顶部提示执行升级清理。

### 6.2 卸载方式

卸载完全不影响你的其他笔记与 Trilium 原生搜索：

1. 在 **Configure Launchbar** 中删除 **Quick Search** Script Launcher。
2. 删除笔记树中的 `Trilium Quick Search` 整个目录节点。
3. 刷新 Trilium 界面（`Ctrl+R` / `Cmd+R`）。

---

## 7. 本地开发与构建

环境要求：Node.js `>= 20`、pnpm `>= 10`（仓库使用 pnpm `12`）。

```bash
# 安装依赖
pnpm install

# TypeScript 类型检查
pnpm run typecheck

# 运行单元测试（搜索、拼音、多音字、排序、增量索引、历史、配置、升级与 ZIP 清单）
pnpm test

# 构建前端/后端脚本并生成可直接导入 Trilium 的插件 ZIP 包
pnpm run build
```

构建产物位于 `dist/`（源码与产物完全分离）：

- `dist/scripts/*.js`：打包后的各 Trilium 脚本源码
- `dist/trilium-quick-search-v0.1.2.zip`：可直接导入 TriliumNext 的插件安装包
- `dist/trilium-quick-search-v0.1.2.zip.sha256`：校验文件

### 自动发布（GitHub Actions）

仓库已配置 `.github/workflows/release.yml`：当推送形如 `v0.1.0` 的版本 Tag（且与 `package.json` 中的 `version` 一致）时，自动执行类型检查、单元测试、构建插件 ZIP，并上传至对应的 GitHub Release。

---

## 8. 已知限制与待人工验收项

### 8.1 已知限制

1. **原生最近访问历史 API 限制**：截至 TriliumNext `0.108.0`，原生最近打开记录存储在内部 `recent_notes` 表 / `BRecentNote` 中，官方 `FrontendScriptApi` 与 `BackendScriptApi` 并未提供公开的读取接口。为严格遵守「不直接操作数据库、不 Hook 内部模块」的原则，本插件通过官方 `NoteContextAwareWidget` 生命周期事件（`refreshWithNote`、`noteSwitchedAndActivatedEvent`、`activeContextChangedEvent`）维护独立、持久化的最近打开历史（存储在插件自身 `Quick Search History` 笔记与 `localStorage` 中）；同时保留了对未来可能新增的 `api.getRecentNotes()` 的兼容探测。因此，首次安装插件前通过原生界面打开的历史笔记不会自动出现在插件的「最近打开」列表中，安装后通过任意方式打开的笔记均会自动记录。
2. **仅索引笔记标题**：第一版仅对笔记标题建立拼音与搜索索引，不对正文内容建立拼音索引。
3. **受保护笔记（Protected Notes）**：未解锁 Protected Session 时，受保护笔记的标题不可读且不会被索引；解锁后刷新/重建索引即可在当前会话中搜索，锁定并刷新后会自动移出索引。
4. **安全导入限制**：导入 ZIP 时必须取消勾选 `Safe import`，否则 Trilium 会剥离脚本与 `#widget` 属性。

### 8.2 待人工验收清单（需在真实 TriliumNext 0.108.0 客户端执行）

以下自动化单元测试已完成（19/19 通过），以下依赖真实 TriliumNext 0.108.0 桌面/Web 运行环境的项目标记为**待人工验收**：

- [ ] 在 TriliumNext `0.108.0` 桌面端与 Web 端导入 `dist/trilium-quick-search-v0.1.0.zip`（取消 Safe import）并运行 `Setup & Upgrade Plugin`
- [ ] 验证快捷入口栏图标与默认快捷键 `Ctrl+Shift+J` 唤起，修改快捷键后即时生效且不影响原生 `Ctrl+J`
- [ ] 验证中文输入法（搜狗 / 微软拼音 / macOS 拼音）组合选词按 `Enter` 不误触发打开笔记
- [ ] 验证三种打开方式（当前 Tab、新建 Tab 并切换、后台新建 Tab）及鼠标左键 / `Ctrl(Cmd)+左键` / 中键
- [ ] 验证亮色、暗色及自定义主题样式显示
- [ ] 验证笔记新增、重命名、移动、删除、克隆、归档及受保护会话解锁/锁定后的索引同步
- [ ] 验证重复导入或升级到新版本 ZIP 后，运行 `Setup & Upgrade Plugin` 保留配置、快捷键与历史且无重复 Launcher/Widget
- [ ] 验证卸载后不影响其他笔记与原生搜索功能
