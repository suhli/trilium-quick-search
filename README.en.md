# Trilium Quick Search

[中文文档](./README.md)

**Trilium Quick Search** (`trilium-quick-search` `v0.1.2`) is an enhanced quick note-title search plugin for **TriliumNext `0.108.0` and newer**. Built exclusively on Trilium's native Script, Widget (`#widget`), Script Launcher, and Promoted Attributes mechanisms, it provides a standalone Jump-to-Note-style modal with Chinese, case-insensitive English, full Pinyin, Pinyin initials, mixed, fuzzy, and polyphone title search.

- **Zero Trilium forks, zero core edits, zero hooks into native search, zero database schema changes, and zero metadata written to user notes.**
- **100% offline runtime**: `pinyin-pro` and all dependencies are bundled locally with no CDN or external network requests.
- **Compatible with both Desktop and Web clients**, adapting automatically to Light, Dark, and custom Trilium themes.

---

## 1. Features & Compatibility

- **Target Version**: TriliumNext `0.108.0` (designed for forward compatibility with later releases).
- **Title Search Capabilities**:
  - Chinese and case-insensitive English title search
  - Full Pinyin search powered by `pinyin-pro`
  - Pinyin initials search
  - Mixed Chinese + Pinyin + English + numbers and multi-term space-separated search
  - Fuzzy non-contiguous matching
  - Polyphone support (contextual reading prioritized + alternative readings, plus `ü` / `v` / `u` aliases)
  - Character-accurate match highlighting
  - Relevance-first ranking (Exact > Prefix > Substring > Full Pinyin > Mixed/Initials > Fuzzy) with recency as a secondary tie-breaking boost
- **Multi-Threaded Indexing & Performance**:
  - **Inline Frontend `Web Worker`**: Lazily spawns a dedicated background OS thread on first open to run `pinyin-pro` tokenization, title indexing, and search completely off the UI thread (zero dictionary parse cost on Trilium startup); automatically falls back to chunked async execution if a strict reverse-proxy CSP blocks `blob:` workers
  - Incremental invalidation and updates via official `entitiesReloadedEvent` on note create, rename, move, delete, and sync (reusing cached Pinyin tokens whenever a title is unchanged)
  - Automatically adapts to `backendScriptingEnabled` (single-RTT backend snapshot when enabled; pure-frontend batched `api.getNotes()` traversal out of the box when disabled)
  - Proper handling of cloned notes (deduplicated with clone count badge), archived notes (excluded by default; optionally included with lower rank and badge), and protected notes (strictly respecting Trilium's Protected Session access boundary)
- **Recently Opened Notes**:
  - Displays recently opened notes in reverse chronological order when the query is empty (deduplicated and pruned when notes are deleted)
- **Bilingual UI**: Auto-detects language or switches explicitly between Simplified Chinese (`zh-CN`) and English (`en`).

---

## 2. Installation & Activation

### 2.1 Import the Plugin ZIP

1. Download `trilium-quick-search-v0.1.2.zip` from GitHub Releases (or build locally via `pnpm run build` to generate it under `dist/`).
2. In Trilium's note tree, right-click any parent folder and select **Import into note**.
3. Choose `trilium-quick-search-v0.1.2.zip`.
4. **Important**: **Uncheck `Safe import`** in the import dialog (Trilium's safe import strips `#widget` and executable script attributes), then click **Import**.

Importing creates the complete `Trilium Quick Search` subtree automatically — no manual script creation or copy-pasting required:

- `Trilium Quick Search` (plugin root with stable plugin ID and version)
  - `Quick Search Config` (Promoted Attributes configuration note)
  - `Quick Search Runtime` (`#widget` frontend runtime & modal UI)
  - `Quick Search Launcher Action` (target script for Script Launcher)
  - `Setup & Upgrade Plugin` (idempotent setup, upgrade migration, and cleanup script)
  - `Rebuild Search Index` (manual index rebuild action)
  - `Clear Recent History` (manual recent history cleanup action)
  - `Quick Search History` (plugin-owned JSON history storage note)

### 2.2 Activate & Add to Launchbar

1. Reload Trilium (`Ctrl+R` / `Cmd+R`) after importing so the `#widget` runtime activates.
2. **Works out of the box (even with `backendScriptingEnabled=false`)**: TriliumNext `0.108.0` disables backend scripting by default; this plugin automatically falls back to a pure-frontend mode and binds the default `Ctrl+Shift+J` shortcut automatically until a native Launchbar Script Launcher is added.
3. Add the Quick Search icon to the Launchbar using any of these options:
   - **One-click inside the modal (recommended, no backend scripting needed)**: Press `Ctrl+Shift+J` and click **Add to Launchbar** in the banner.
   - **Setup/Upgrade script (when `backendScriptingEnabled=true`)**: Open `Trilium Quick Search -> Setup & Upgrade Plugin` and click **Execute**.
   - **Manual UI setup**: Follow Section 3 below via **Configure Launchbar**.

---

## 3. Adding to the Launchbar

> **Important**: In TriliumNext `0.108.0`, **Options -> Shortcuts** only lists built-in Trilium actions — it does **not** list Script Launchers. Manage the Quick Search launcher icon and shortcut in **Configure Launchbar**.

To add or adjust it manually:

1. Right-click the left launchbar (or open the global menu) and choose **Configure Launchbar**.
2. Under **Visible launchers**, click **Add a script launcher**.
3. Configure:
   - **Title**: `Quick Search`
   - **Icon**: `bx-search-alt` (recommended)
   - **Script**: select `Quick Search Launcher Action`
   - **Keyboard shortcut**: `ctrl+shift+j` (does not override native `Ctrl+J`; **note that Chrome/Edge Web clients reserve `Ctrl+Shift+J` for DevTools Console — rebind to e.g. `alt+k` or `ctrl+shift+k` in Configure Launchbar on Web**)

> As soon as a native Quick Search Script Launcher exists in the Launchbar, the runtime automatically unbinds its fallback shortcut so the Script Launcher remains the single source of truth.

---

## 4. Changing Shortcuts & Configuration

### 4.1 Launch Shortcut

To avoid maintaining two competing shortcut configurations, **the launch shortcut is managed solely by Trilium's native Script Launcher**:

1. Open **Configure Launchbar**.
2. Select **Quick Search** and edit its **Keyboard shortcut**.
3. Default shortcut is `Ctrl+Shift+J`, keeping native `Ctrl+J` (Jump to Note) untouched.

### 4.2 Plugin Settings

Open `Trilium Quick Search -> Quick Search Config` and edit options directly in the **Promoted Attributes** panel. Changes reload automatically and take effect immediately:

| Attribute | Default | Description |
| --- | --- | --- |
| `enableFullPinyin` | `true` | Enable full Pinyin matching |
| `enableInitials` | `true` | Enable Pinyin initials matching |
| `enableMixedSearch` | `true` | Enable mixed Chinese/Pinyin/English/number matching |
| `enableFuzzyMatch` | `true` | Enable fuzzy non-contiguous matching |
| `showRecentNotes` | `true` | Show recently opened notes when input is empty |
| `showNotePath` | `true` | Display parent folder path under note title |
| `enableHighlight` | `true` | Highlight matched characters in results |
| `maxResults` | `50` | Maximum search results returned (1–500) |
| `maxRecentNotes` | `30` | Maximum recent notes retained (1–200) |
| `includeArchived` | `false` | Include archived notes in search (ranked lower and badged) |
| `language` | `auto` | UI language: `auto` / `zh-CN` / `en` |

### 4.3 Manual Index Rebuild & Clear History

You can trigger either action from:

- **Modal header icon buttons** (right side of the search input: refresh icon for Rebuild Index, history icon for Clear Recent History), or
- Running the `Rebuild Search Index` or `Clear Recent History` notes inside the plugin folder.

---

## 5. Search Examples & Keyboard / Mouse Controls

### 5.1 Search Examples

For a note titled **「微信机器人开发」**, all of the following queries match with exact character highlighting:

- `微信` (Chinese literal match)
- `weixin` (full Pinyin)
- `wx` / `wxjqr` (Pinyin initials)
- `weixin机器人` / `weixinjqr` (mixed)
- `weixinjiqiren` (continuous full Pinyin)
- `wxkf` / `微开发` (fuzzy match)

Case-insensitive English (`api`, `DESIGN`), mixed alphanumeric (`2026年Trilium插件v2` -> `2026ntrilium`, `triliumcj`), and polyphones (`重庆银行` -> `chongqing`, `zhongqing`, `yinhang`, `yinxing`) are all supported.

### 5.2 Modal Controls

| Action (Windows / Linux) | Action (macOS) | Behavior |
| --- | --- | --- |
| `↑` / `↓` | `↑` / `↓` | Move selection |
| `Enter` | `Enter` | Open in current tab |
| `Ctrl+Enter` | `Cmd+Enter` (also `Ctrl+Enter`) | Open in new tab and switch focus |
| `Ctrl+Shift+Enter` | `Cmd+Shift+Enter` | Open in new background tab |
| `Esc` | `Esc` | Close modal and restore focus |
| Left Click | Left Click | Open in current tab |
| `Ctrl+Left Click` | `Cmd+Left Click` | Open in new tab and switch focus |
| Middle Click | Middle Click | Open in new background tab |

> IME Safety: `compositionstart`, `compositionend`, `event.isComposing`, and `keyCode === 229` are handled carefully so pressing `Enter` while confirming Chinese IME candidates never triggers opening a note.

---

## 6. Upgrading & Uninstalling

### 6.1 Trilium Import Behavior & Upgrade Flow

**Important**: In TriliumNext's ZIP importer (`services/import/zip.ts`), importing a ZIP archive always allocates new `noteId`s via `noteIdMap` and creates a new subtree — it **does not overwrite** an existing plugin subtree.

To make upgrades seamless and idempotent:

1. Import the newer `trilium-quick-search-vX.Y.Z.zip` (with `Safe import` unchecked).
2. Open `Setup & Upgrade Plugin` inside the **new** plugin folder and click **Execute**.
   - Selects the newest semver copy as canonical;
   - Migrates all customized values from your old `Quick Search Config` while preserving defaults for new options;
   - Merges and deduplicates entries from `Quick Search History`;
   - Preserves your existing Script Launcher (custom shortcut, icon, and launchbar visibility), re-pointing only its `~script` relation to the new action note and removing any duplicate launchers;
   - Strips `#widget` from obsolete copies and removes old duplicate plugin subtrees.
3. Reload Trilium (`Ctrl+R` / `Cmd+R`).

> Even before running `Setup & Upgrade Plugin`, the runtime enforces a versioned singleton guard on `window.__triliumQuickSearch` so duplicate imports never register duplicate listeners or modals.

### 6.2 Uninstalling

Uninstalling leaves all user notes and Trilium's native search completely untouched:

1. Remove the **Quick Search** Script Launcher in **Configure Launchbar**.
2. Delete the `Trilium Quick Search` root note subtree.
3. Reload Trilium (`Ctrl+R` / `Cmd+R`).

---

## 7. Local Development & Build

Prerequisites: Node.js `>= 20`, pnpm `>= 10` (tested with pnpm `12`).

```bash
# Install dependencies
pnpm install

# TypeScript typecheck
pnpm run typecheck

# Run unit tests
pnpm test

# Bundle scripts and generate the importable Trilium plugin ZIP
pnpm run build
```

Build outputs are written to `dist/` (kept separate from `src/`):

- `dist/scripts/*.js` — compiled Trilium frontend/backend bundles
- `dist/trilium-quick-search-v0.1.2.zip` — ready-to-import Trilium ZIP archive
- `dist/trilium-quick-search-v0.1.2.zip.sha256` — SHA256 checksum

### Automated Releases (GitHub Actions)

`.github/workflows/release.yml` automatically runs typechecking, unit tests, builds the plugin ZIP (and SHA256 checksum), and publishes them to GitHub Releases whenever a version tag (`v*`, matching `package.json`) is pushed.

---

## 8. Known Limitations & Manual Verification Checklist

### 8.1 Known Limitations

1. **Native Recent Notes API Limitation**: As of TriliumNext `0.108.0`, native recent note visits live in the internal `recent_notes` table / `BRecentNote` and are not exposed via a public `FrontendScriptApi` or `BackendScriptApi` method. Strictly adhering to the rule against direct SQL queries or internal module hooks, this plugin tracks note activations via official `NoteContextAwareWidget` lifecycle events (`refreshWithNote`, `noteSwitchedAndActivatedEvent`, `activeContextChangedEvent`) and persists them into its own `Quick Search History` note (with `localStorage` fallback), while defensively checking for `api.getRecentNotes()` in case a future TriliumNext release adds it. Visits made before installing the plugin will therefore not appear retroactively in the plugin's recent list, while all visits afterward (including via Trilium's native UI) are recorded.
2. **Title-Only Indexing**: Version `0.1.0` indexes note titles only and does not build a Pinyin index over note body contents.
3. **Protected Notes**: Protected notes remain hidden from the index whenever no Protected Session is active. Once unlocked, rebuilding/refreshing indexes decrypted titles for the active session, and locking + refreshing removes them.
4. **Safe Import**: Unchecking `Safe import` is required when importing the ZIP so Trilium retains executable JS and `#widget` attributes.

### 8.2 Pending Manual Acceptance (Live TriliumNext 0.108.0 Client)

All core unit tests pass (19/19). Because no live TriliumNext `0.108.0` desktop/web instance is running in the build environment, the following end-to-end checks remain **pending manual verification**:

- [ ] Import `dist/trilium-quick-search-v0.1.0.zip` (Safe import unchecked) and run `Setup & Upgrade Plugin` on TriliumNext `0.108.0` Desktop & Web
- [ ] Verify launchbar icon, default `Ctrl+Shift+J` shortcut, custom shortcut edits, and non-interference with native `Ctrl+J`
- [ ] Verify Chinese IME composition (`Enter` during candidate selection does not prematurely open a note)
- [ ] Verify all three tab-opening modes via keyboard (`Enter`, `Ctrl/Cmd+Enter`, `Ctrl/Cmd+Shift+Enter`) and mouse (Left Click, `Ctrl/Cmd+Left Click`, Middle Click)
- [ ] Verify Light, Dark, and custom Trilium themes
- [ ] Verify index updates after creating, renaming, moving, deleting, cloning, archiving, and unlocking/locking protected notes
- [ ] Verify duplicate import / version upgrade preserves user config, shortcut, and history without duplicate launchers or widgets
- [ ] Verify uninstall removes all plugin artifacts without affecting user notes or native search
