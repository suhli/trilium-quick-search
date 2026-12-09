import { CONFIG_PROMOTED_ATTRIBUTES } from "../src/core/config.js";
import {
  DEFAULT_SHORTCUT,
  LABEL_PLUGIN_ID,
  LABEL_PLUGIN_ROLE,
  LABEL_PLUGIN_VERSION,
  PLUGIN_ID,
  PLUGIN_ROLES,
  PLUGIN_VERSION,
  TARGET_TRILIUM_VERSION
} from "../src/core/constants.js";

export interface TriliumZipAttribute {
  type: "label" | "relation";
  name: string;
  value: string;
  isInheritable: boolean;
  position: number;
}

export interface TriliumZipFileEntry {
  isClone: boolean;
  noteId: string;
  notePath: string[];
  title: string;
  notePosition: number;
  prefix: string | null;
  isExpanded: boolean;
  type: "text" | "code";
  mime: string;
  attributes: TriliumZipAttribute[];
  dataFileName: string;
  dirFileName?: string;
  children?: TriliumZipFileEntry[];
}

export interface TriliumZipMeta {
  formatVersion: 1;
  appVersion: string;
  files: TriliumZipFileEntry[];
}

export interface BuiltScriptBundles {
  runtimeJs: string;
  launcherActionJs: string;
  setupUpgradeJs: string;
  rebuildIndexJs: string;
  clearHistoryJs: string;
}

export interface ZipPackageFile {
  zipPath: string;
  content: string;
}

export interface BuiltTriliumZipPackage {
  meta: TriliumZipMeta;
  files: ZipPackageFile[];
}

function makeLabel(
  name: string,
  value: string,
  position: number,
  isInheritable: boolean = false
): TriliumZipAttribute {
  return {
    type: "label",
    name,
    value,
    isInheritable,
    position
  };
}

function buildRootNoteHtml(version: string): string {
  return [
    `<h1>Trilium Quick Search v${version}</h1>`,
    `<p>TriliumNext 增强型笔记标题快速搜索插件（支持中文、全拼、首字母、混合、模糊匹配与多音字）。</p>`,
    `<p>Enhanced quick title search plugin for TriliumNext (Chinese, full Pinyin, initials, mixed, fuzzy &amp; polyphone matching).</p>`,
    `<h2>启用与升级步骤 / Setup &amp; Upgrade</h2>`,
    `<ol>`,
    `<li>确保导入 ZIP 时已取消勾选 <strong>Safe import（安全导入）</strong>，然后刷新界面（<code>Ctrl+R</code> / <code>Cmd+R</code>）。</li>`,
    `<li>刷新后即可直接按 <code>${DEFAULT_SHORTCUT}</code> 唤起快速搜索弹窗（无需开启后端脚本即可开箱使用）。</li>`,
    `<li>如需在左侧快捷入口栏显示图标并自定义快捷键：可在弹窗顶部点击 <strong>添加到快捷入口栏</strong>，或在开启后端脚本后运行子节点 <strong>Setup &amp; Upgrade Plugin</strong>，或通过 <strong>Configure Launchbar（配置快捷入口栏）-&gt; 添加脚本启动器</strong> 选择 <code>Quick Search Launcher Action</code>。</li>`,
    `</ol>`,
    `<h2>配置与快捷键说明 / Configuration &amp; Shortcut</h2>`,
    `<ul>`,
    `<li>搜索选项请在子节点 <strong>Quick Search Config</strong> 的 Promoted Attributes 面板中修改，修改后即时生效。</li>`,
    `<li><strong>重要</strong>：TriliumNext 的「选项 -&gt; 快捷键」仅包含系统内置动作，不包含脚本启动器。自定义唤起快捷键请前往 <strong>左侧快捷入口栏右键 -&gt; Configure Launchbar（配置快捷入口栏）-&gt; Quick Search</strong> 修改。</li>`,
    `</ul>`
  ].join("\n");
}

function buildConfigNoteHtml(): string {
  return [
    `<h2>Quick Search 配置 / Configuration</h2>`,
    `<p>请直接在上方 <strong>Promoted Attributes</strong> 区域修改各项配置，保存后即时生效，无需修改代码。</p>`,
    `<p>Edit options directly in the <strong>Promoted Attributes</strong> panel above. Changes take effect immediately.</p>`,
    `<h3>关于唤起快捷键 / About Launch Shortcut</h3>`,
    `<p>唤起快捷键（默认 <code>${DEFAULT_SHORTCUT}</code>）由 Trilium 原生 <strong>Script Launcher</strong> 统一管理，请通过 <strong>Configure Launchbar（配置快捷入口栏）-&gt; Quick Search</strong> 修改，插件不维护第二套快捷键配置。</p>`,
    `<p>The launch shortcut (default <code>${DEFAULT_SHORTCUT}</code>) is managed natively by Trilium's <strong>Script Launcher</strong> (Configure Launchbar -&gt; Quick Search) to avoid duplicate shortcut settings.</p>`
  ].join("\n");
}

export function buildTriliumZipPackage(
  bundles: BuiltScriptBundles,
  version: string = PLUGIN_VERSION
): BuiltTriliumZipPackage {
  const rootId = "tqsRoot00001";
  const configId = "tqsConf00002";
  const runtimeId = "tqsRunt00003";
  const launcherActionId = "tqsActn00004";
  const setupScriptId = "tqsSetp00005";
  const rebuildScriptId = "tqsRbld00006";
  const clearHistoryScriptId = "tqsClrh00007";
  const historyDataId = "tqsHist00008";

  const rootDir = "Trilium Quick Search";

  const configAttributes: TriliumZipAttribute[] = [
    makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
    makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.CONFIG, 20),
    makeLabel("iconClass", "bx bx-cog", 30)
  ];

  let pos = 40;
  for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
    configAttributes.push(makeLabel(`label:${spec.key}`, spec.definition, pos));
    pos += 10;
    configAttributes.push(makeLabel(spec.key, spec.defaultValue, pos));
    pos += 10;
  }

  const initialHistoryJson = JSON.stringify(
    {
      version: 1,
      updatedAt: 0,
      entries: []
    },
    null,
    2
  );

  const children: TriliumZipFileEntry[] = [
    {
      isClone: false,
      noteId: configId,
      notePath: [rootId, configId],
      title: "Quick Search Config",
      notePosition: 10,
      prefix: null,
      isExpanded: false,
      type: "text",
      mime: "text/html",
      attributes: configAttributes,
      dataFileName: "Quick Search Config.html"
    },
    {
      isClone: false,
      noteId: runtimeId,
      notePath: [rootId, runtimeId],
      title: "Quick Search Runtime",
      notePosition: 20,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/javascript;env=frontend",
      attributes: [
        makeLabel("widget", "", 10),
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 20),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.RUNTIME, 30),
        makeLabel(LABEL_PLUGIN_VERSION, version, 40),
        makeLabel("readOnly", "", 50)
      ],
      dataFileName: "Quick Search Runtime.js"
    },
    {
      isClone: false,
      noteId: launcherActionId,
      notePath: [rootId, launcherActionId],
      title: "Quick Search Launcher Action",
      notePosition: 30,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/javascript;env=frontend",
      attributes: [
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.LAUNCHER_ACTION, 20),
        makeLabel("iconClass", "bx bx-search-alt", 30),
        makeLabel("readOnly", "", 40)
      ],
      dataFileName: "Quick Search Launcher Action.js"
    },
    {
      isClone: false,
      noteId: setupScriptId,
      notePath: [rootId, setupScriptId],
      title: "Setup & Upgrade Plugin",
      notePosition: 40,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/javascript;env=backend",
      attributes: [
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.SETUP_SCRIPT, 20),
        makeLabel(LABEL_PLUGIN_VERSION, version, 30),
        makeLabel("iconClass", "bx bx-wrench", 40),
        makeLabel("readOnly", "", 50)
      ],
      dataFileName: "Setup & Upgrade Plugin.js"
    },
    {
      isClone: false,
      noteId: rebuildScriptId,
      notePath: [rootId, rebuildScriptId],
      title: "Rebuild Search Index",
      notePosition: 50,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/javascript;env=frontend",
      attributes: [
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.REBUILD_INDEX_SCRIPT, 20),
        makeLabel("iconClass", "bx bx-refresh", 30),
        makeLabel("readOnly", "", 40)
      ],
      dataFileName: "Rebuild Search Index.js"
    },
    {
      isClone: false,
      noteId: clearHistoryScriptId,
      notePath: [rootId, clearHistoryScriptId],
      title: "Clear Recent History",
      notePosition: 60,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/javascript;env=frontend",
      attributes: [
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.CLEAR_HISTORY_SCRIPT, 20),
        makeLabel("iconClass", "bx bx-history", 30),
        makeLabel("readOnly", "", 40)
      ],
      dataFileName: "Clear Recent History.js"
    },
    {
      isClone: false,
      noteId: historyDataId,
      notePath: [rootId, historyDataId],
      title: "Quick Search History",
      notePosition: 70,
      prefix: null,
      isExpanded: false,
      type: "code",
      mime: "application/json",
      attributes: [
        makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
        makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.HISTORY, 20),
        makeLabel("iconClass", "bx bx-time-five", 30),
        makeLabel("readOnly", "", 40)
      ],
      dataFileName: "Quick Search History.json"
    }
  ];

  const meta: TriliumZipMeta = {
    formatVersion: 1,
    appVersion: TARGET_TRILIUM_VERSION,
    files: [
      {
        isClone: false,
        noteId: rootId,
        notePath: [rootId],
        title: "Trilium Quick Search",
        notePosition: 10,
        prefix: null,
        isExpanded: false,
        type: "text",
        mime: "text/html",
        attributes: [
          makeLabel(LABEL_PLUGIN_ID, PLUGIN_ID, 10),
          makeLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.ROOT, 20),
          makeLabel(LABEL_PLUGIN_VERSION, version, 30),
          makeLabel("iconClass", "bx bx-search-alt", 40)
        ],
        dataFileName: "Trilium Quick Search.html",
        dirFileName: rootDir,
        children
      }
    ]
  };

  const files: ZipPackageFile[] = [
    {
      zipPath: "!!!meta.json",
      content: JSON.stringify(meta, null, 2)
    },
    {
      zipPath: "Trilium Quick Search.html",
      content: buildRootNoteHtml(version)
    },
    {
      zipPath: `${rootDir}/Quick Search Config.html`,
      content: buildConfigNoteHtml()
    },
    {
      zipPath: `${rootDir}/Quick Search Runtime.js`,
      content: bundles.runtimeJs
    },
    {
      zipPath: `${rootDir}/Quick Search Launcher Action.js`,
      content: bundles.launcherActionJs
    },
    {
      zipPath: `${rootDir}/Setup & Upgrade Plugin.js`,
      content: bundles.setupUpgradeJs
    },
    {
      zipPath: `${rootDir}/Rebuild Search Index.js`,
      content: bundles.rebuildIndexJs
    },
    {
      zipPath: `${rootDir}/Clear Recent History.js`,
      content: bundles.clearHistoryJs
    },
    {
      zipPath: `${rootDir}/Quick Search History.json`,
      content: initialHistoryJson
    }
  ];

  return { meta, files };
}
