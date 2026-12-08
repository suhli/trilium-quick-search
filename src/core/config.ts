import { CONFIG_ATTR_KEYS } from "./constants.js";
import type { QuickSearchConfig, SupportedLanguage } from "./types.js";

export const DEFAULT_CONFIG: QuickSearchConfig = {
  enableFullPinyin: true,
  enableInitials: true,
  enableMixedSearch: true,
  enableFuzzyMatch: true,
  showRecentNotes: true,
  showNotePath: true,
  enableHighlight: true,
  maxResults: 50,
  maxRecentNotes: 30,
  includeArchived: false,
  language: "auto"
};

export interface PromotedAttributeSpec {
  key: string;
  defaultValue: string;
  definition: string;
}

export const CONFIG_PROMOTED_ATTRIBUTES: PromotedAttributeSpec[] = [
  {
    key: CONFIG_ATTR_KEYS.ENABLE_FULL_PINYIN,
    defaultValue: "true",
    definition: "promoted,alias=启用全拼搜索 / Enable Full Pinyin,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.ENABLE_INITIALS,
    defaultValue: "true",
    definition: "promoted,alias=启用首字母搜索 / Enable Pinyin Initials,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.ENABLE_MIXED_SEARCH,
    defaultValue: "true",
    definition: "promoted,alias=启用混合搜索 / Enable Mixed Search,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.ENABLE_FUZZY_MATCH,
    defaultValue: "true",
    definition: "promoted,alias=启用模糊匹配 / Enable Fuzzy Match,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.SHOW_RECENT_NOTES,
    defaultValue: "true",
    definition: "promoted,alias=显示最近打开 / Show Recent Notes,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.SHOW_NOTE_PATH,
    defaultValue: "true",
    definition: "promoted,alias=显示笔记路径 / Show Note Path,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.ENABLE_HIGHLIGHT,
    defaultValue: "true",
    definition: "promoted,alias=匹配高亮 / Highlight Matches,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.MAX_RESULTS,
    defaultValue: "50",
    definition: "promoted,alias=最大搜索结果数 / Max Search Results,single,number"
  },
  {
    key: CONFIG_ATTR_KEYS.MAX_RECENT_NOTES,
    defaultValue: "30",
    definition: "promoted,alias=最近打开记录数 / Max Recent Notes,single,number"
  },
  {
    key: CONFIG_ATTR_KEYS.INCLUDE_ARCHIVED,
    defaultValue: "false",
    definition: "promoted,alias=包含归档笔记 / Include Archived Notes,single,boolean"
  },
  {
    key: CONFIG_ATTR_KEYS.LANGUAGE,
    defaultValue: "auto",
    definition: "promoted,alias=界面语言 (auto/zh-CN/en) / Language,single,text"
  }
];

function parseBoolean(value: string | null | undefined, fallback: boolean): boolean {
  if (value === null || value === undefined) {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no" || normalized === "off") {
    return false;
  }
  return fallback;
}

function parseClampedInt(
  value: string | null | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (value === null || value === undefined || String(value).trim() === "") {
    return fallback;
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, parsed));
}

function parseLanguage(value: string | null | undefined, fallback: SupportedLanguage): SupportedLanguage {
  if (!value) {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "auto") {
    return "auto";
  }
  if (normalized === "zh" || normalized === "zh-cn" || normalized === "zh_cn") {
    return "zh-CN";
  }
  if (normalized === "en" || normalized === "en-us" || normalized === "en_us") {
    return "en";
  }
  return fallback;
}

export function parseConfigFromAttributes(
  attrs: Record<string, string | null | undefined>
): QuickSearchConfig {
  return {
    enableFullPinyin: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.ENABLE_FULL_PINYIN],
      DEFAULT_CONFIG.enableFullPinyin
    ),
    enableInitials: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.ENABLE_INITIALS],
      DEFAULT_CONFIG.enableInitials
    ),
    enableMixedSearch: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.ENABLE_MIXED_SEARCH],
      DEFAULT_CONFIG.enableMixedSearch
    ),
    enableFuzzyMatch: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.ENABLE_FUZZY_MATCH],
      DEFAULT_CONFIG.enableFuzzyMatch
    ),
    showRecentNotes: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.SHOW_RECENT_NOTES],
      DEFAULT_CONFIG.showRecentNotes
    ),
    showNotePath: parseBoolean(attrs[CONFIG_ATTR_KEYS.SHOW_NOTE_PATH], DEFAULT_CONFIG.showNotePath),
    enableHighlight: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.ENABLE_HIGHLIGHT],
      DEFAULT_CONFIG.enableHighlight
    ),
    maxResults: parseClampedInt(
      attrs[CONFIG_ATTR_KEYS.MAX_RESULTS],
      DEFAULT_CONFIG.maxResults,
      1,
      500
    ),
    maxRecentNotes: parseClampedInt(
      attrs[CONFIG_ATTR_KEYS.MAX_RECENT_NOTES],
      DEFAULT_CONFIG.maxRecentNotes,
      1,
      200
    ),
    includeArchived: parseBoolean(
      attrs[CONFIG_ATTR_KEYS.INCLUDE_ARCHIVED],
      DEFAULT_CONFIG.includeArchived
    ),
    language: parseLanguage(attrs[CONFIG_ATTR_KEYS.LANGUAGE], DEFAULT_CONFIG.language)
  };
}
