import type { SupportedLanguage } from "../core/types.js";

export type ResolvedLocale = "zh-CN" | "en";

export interface UiStrings {
  placeholder: string;
  recentHeading: string;
  resultsHeading: (count: number, totalIndexed: number) => string;
  indexingMessage: (processed: number, total: number) => string;
  loadingMessage: string;
  emptyRecent: string;
  emptyResults: (query: string) => string;
  errorTitle: string;
  retryButton: string;
  rebuildIndexTitle: string;
  rebuildIndexDone: (count: number) => string;
  clearHistoryTitle: string;
  clearHistoryDone: string;
  duplicateWarning: string;
  launcherMissingBanner: string;
  addLauncherButton: string;
  addLauncherDone: string;
  badgeCloned: (count: number) => string;
  badgeArchived: string;
  badgeProtected: string;
  hintSelect: { keys: string; label: string };
  hintOpen: { keys: string; label: string };
  hintNewTab: { keys: string; label: string };
  hintBgTab: { keys: string; label: string };
  hintClose: { keys: string; label: string };
  notReadyNotice: string;
  openErrorPrefix: string;
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const platform = (navigator.platform || navigator.userAgent || "").toLowerCase();
  return platform.includes("mac");
}

export function resolveLocale(setting: SupportedLanguage): ResolvedLocale {
  if (setting === "zh-CN" || setting === "en") {
    return setting;
  }
  const docLang = typeof document !== "undefined" ? document.documentElement?.lang || "" : "";
  const navLang = typeof navigator !== "undefined" ? navigator.language || "" : "";
  const candidate = (docLang || navLang).toLowerCase();
  return candidate.startsWith("zh") ? "zh-CN" : "en";
}

export function getUiStrings(locale: ResolvedLocale, isMac: boolean): UiStrings {
  const mod = isMac ? "⌘" : "Ctrl";
  const modShift = isMac ? "⌘+⇧" : "Ctrl+Shift";

  if (locale === "zh-CN") {
    return {
      placeholder: "快速搜索笔记标题（支持中文 / 全拼 / 首字母 / 混合）...",
      recentHeading: "最近打开",
      resultsHeading: (count, total) => `搜索结果（${count} / 共索引 ${total} 条）`,
      indexingMessage: (processed, total) =>
        total > 0 ? `正在建立拼音索引（${processed}/${total}）...` : "正在加载笔记列表...",
      loadingMessage: "正在初始化快速搜索索引...",
      emptyRecent: "暂无最近打开记录，输入关键字开始搜索。",
      emptyResults: (query) => `未找到与「${query}」匹配的笔记标题`,
      errorTitle: "索引加载失败",
      retryButton: "重试",
      rebuildIndexTitle: "重建搜索索引",
      rebuildIndexDone: (count) => `搜索索引已重建（共 ${count} 条笔记）`,
      clearHistoryTitle: "清除最近打开历史",
      clearHistoryDone: "已清除插件最近打开历史",
      duplicateWarning: "检测到多个插件副本，请运行「Setup & Upgrade Plugin」完成升级清理。",
      launcherMissingBanner:
        "尚未添加到左侧快捷入口栏（当前通过内置默认快捷键 Ctrl+Shift+J 唤起；添加后可在「配置快捷入口栏」修改快捷键）。",
      addLauncherButton: "添加到快捷入口栏",
      addLauncherDone: "已添加到左侧快捷入口栏！可在「配置快捷入口栏」中修改图标和快捷键。",
      badgeCloned: (count) => `克隆×${count}`,
      badgeArchived: "已归档",
      badgeProtected: "受保护",
      hintSelect: { keys: "↑↓", label: "选择" },
      hintOpen: { keys: "Enter", label: "打开" },
      hintNewTab: { keys: `${mod}+Enter`, label: "新标签页" },
      hintBgTab: { keys: `${modShift}+Enter / 中键`, label: "后台打开" },
      hintClose: { keys: "Esc", label: "关闭" },
      notReadyNotice: "Trilium Quick Search 尚未完成初始化，请刷新页面 (Ctrl+R) 后重试。",
      openErrorPrefix: "打开笔记失败："
    };
  }

  return {
    placeholder: "Quick search note titles (Chinese / Pinyin / Initials / Mixed)...",
    recentHeading: "Recently Opened",
    resultsHeading: (count, total) => `Search Results (${count} of ${total} indexed)`,
    indexingMessage: (processed, total) =>
      total > 0 ? `Building pinyin index (${processed}/${total})...` : "Loading notes...",
    loadingMessage: "Initializing quick search index...",
    emptyRecent: "No recent notes yet. Start typing to search.",
    emptyResults: (query) => `No note titles matching "${query}"`,
    errorTitle: "Failed to load search index",
    retryButton: "Retry",
    rebuildIndexTitle: "Rebuild Search Index",
    rebuildIndexDone: (count) => `Search index rebuilt (${count} notes)`,
    clearHistoryTitle: "Clear Recent History",
    clearHistoryDone: "Plugin recent history cleared",
    duplicateWarning:
      'Multiple plugin copies detected. Run "Setup & Upgrade Plugin" to clean up and migrate.',
    launcherMissingBanner:
      'Not added to Launchbar yet (using default shortcut Ctrl+Shift+J; add to Launchbar to customize shortcut in "Configure Launchbar").',
    addLauncherButton: "Add to Launchbar",
    addLauncherDone:
      'Added to Launchbar! Customize its icon and shortcut in "Configure Launchbar".',
    badgeCloned: (count) => `Cloned×${count}`,
    badgeArchived: "Archived",
    badgeProtected: "Protected",
    hintSelect: { keys: "↑↓", label: "Navigate" },
    hintOpen: { keys: "Enter", label: "Open" },
    hintNewTab: { keys: `${mod}+Enter`, label: "New Tab" },
    hintBgTab: { keys: `${modShift}+Enter / Middle Click`, label: "Background" },
    hintClose: { keys: "Esc", label: "Close" },
    notReadyNotice: "Trilium Quick Search is not initialized yet. Please reload Trilium (Ctrl+R).",
    openErrorPrefix: "Failed to open note: "
  };
}
