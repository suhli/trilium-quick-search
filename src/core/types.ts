export type SupportedLanguage = "auto" | "zh-CN" | "en";

export interface QuickSearchConfig {
  enableFullPinyin: boolean;
  enableInitials: boolean;
  enableMixedSearch: boolean;
  enableFuzzyMatch: boolean;
  showRecentNotes: boolean;
  showNotePath: boolean;
  enableHighlight: boolean;
  maxResults: number;
  maxRecentNotes: number;
  includeArchived: boolean;
  language: SupportedLanguage;
}

export interface NoteRecord {
  noteId: string;
  title: string;
  notePath: string;
  parentPathTitles: string[];
  pathDisplay: string;
  iconClass: string;
  type: string;
  mime: string;
  isArchived: boolean;
  isProtected: boolean;
  isCloned: boolean;
  cloneCount: number;
  dateModified: string;
}

export interface CharPinyinToken {
  index: number;
  char: string;
  lower: string;
  isHan: boolean;
  /** All valid toneless pinyin readings for this character; contextual reading comes first. */
  pinyins: string[];
  /** Deduplicated first letters of all readings. */
  initials: string[];
}

export interface IndexedNote extends NoteRecord {
  titleLower: string;
  tokens: CharPinyinToken[];
  fullPinyin: string;
  initials: string;
  hasHan: boolean;
}

export type MatchType =
  | "exact"
  | "prefix"
  | "substring"
  | "full-pinyin"
  | "initials"
  | "mixed"
  | "fuzzy"
  | "recent";

export interface MatchRange {
  start: number;
  end: number;
}

export interface SearchResultItem {
  note: IndexedNote;
  score: number;
  matchType: MatchType;
  matchIndices: number[];
  matchRanges: MatchRange[];
  lastOpenedAt?: number;
}

export interface RecentNoteEntry {
  noteId: string;
  lastOpenedAt: number;
}

export interface PersistedRecentHistory {
  version: number;
  updatedAt: number;
  entries: RecentNoteEntry[];
}
