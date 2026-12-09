export const PLUGIN_ID = "trilium-quick-search";
export const PLUGIN_VERSION = "0.1.2";
export const TARGET_TRILIUM_VERSION = "0.108.0";

export const DEFAULT_LAUNCHER_ID = "tqsQuickSearch";
export const LEGACY_LAUNCHER_IDS = ["al_tqsQuickSearch", "al_tqs_quick_search", "tqsQuickSearch", "tqs_quick_search"] as const;
export const DEFAULT_SHORTCUT = "ctrl+shift+j";
export const DEFAULT_ICON = "bx-search-alt";
export const FALLBACK_SHORTCUT_NAMESPACE = "tqsFallbackShortcut";

export const LABEL_PLUGIN_ID = "tqsPluginId";
export const LABEL_PLUGIN_ROLE = "tqsRole";
export const LABEL_PLUGIN_VERSION = "tqsVersion";

export const PLUGIN_ROLES = {
  ROOT: "root",
  CONFIG: "config",
  RUNTIME: "runtime",
  LAUNCHER_ACTION: "launcher-action",
  SETUP_SCRIPT: "setup-script",
  REBUILD_INDEX_SCRIPT: "rebuild-index-script",
  CLEAR_HISTORY_SCRIPT: "clear-history-script",
  HISTORY: "history",
  LAUNCHER: "launcher"
} as const;

export type PluginRole = (typeof PLUGIN_ROLES)[keyof typeof PLUGIN_ROLES];

export const CONFIG_ATTR_KEYS = {
  ENABLE_FULL_PINYIN: "enableFullPinyin",
  ENABLE_INITIALS: "enableInitials",
  ENABLE_MIXED_SEARCH: "enableMixedSearch",
  ENABLE_FUZZY_MATCH: "enableFuzzyMatch",
  SHOW_RECENT_NOTES: "showRecentNotes",
  SHOW_NOTE_PATH: "showNotePath",
  ENABLE_HIGHLIGHT: "enableHighlight",
  MAX_RESULTS: "maxResults",
  MAX_RECENT_NOTES: "maxRecentNotes",
  INCLUDE_ARCHIVED: "includeArchived",
  LANGUAGE: "language"
} as const;

export const LOCAL_STORAGE_HISTORY_KEY = `${PLUGIN_ID}:recent-history:v1`;
