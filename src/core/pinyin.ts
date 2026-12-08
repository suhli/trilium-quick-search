import { pinyin } from "pinyin-pro";
import type { CharPinyinToken, IndexedNote, NoteRecord } from "./types.js";

const HAN_CHAR_RE = /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]$/;
const HAN_RUN_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;

const singleCharPolyphoneCache = new Map<string, string[]>();

export function isHanChar(ch: string): boolean {
  return ch.length === 1 && HAN_CHAR_RE.test(ch);
}

export function containsHan(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (HAN_CHAR_RE.test(text[i]!)) {
      return true;
    }
  }
  return false;
}

function normalizeSyllable(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ü/g, "v")
    .replace(/[^a-z]/g, "");
}

function expandSyllableAliases(readings: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (val: string) => {
    if (val && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
  };
  for (const r of readings) {
    const norm = normalizeSyllable(r);
    if (!norm) {
      continue;
    }
    push(norm);
    // Allow typing either "lv"/"nv" or "lu"/"nu" for ü syllables.
    if (norm.includes("v")) {
      push(norm.replace(/v/g, "u"));
    }
  }
  return out;
}

export function getCharPolyphones(ch: string): string[] {
  const cached = singleCharPolyphoneCache.get(ch);
  if (cached) {
    return cached;
  }
  const raw = pinyin(ch, {
    multiple: true,
    toneType: "none",
    type: "array",
    v: true
  });
  const readings = expandSyllableAliases(Array.isArray(raw) ? raw : [String(raw)]);
  singleCharPolyphoneCache.set(ch, readings);
  return readings;
}

export function tokenizeTitle(title: string): {
  tokens: CharPinyinToken[];
  fullPinyin: string;
  initials: string;
  hasHan: boolean;
} {
  const len = title.length;
  const contextualReadings = new Array<string>(len);
  let hasHan = false;

  // Compute contextual readings on contiguous Han runs for accurate polyphone prioritization.
  HAN_RUN_RE.lastIndex = 0;
  let runMatch: RegExpExecArray | null;
  while ((runMatch = HAN_RUN_RE.exec(title)) !== null) {
    hasHan = true;
    const run = runMatch[0];
    const startIdx = runMatch.index;
    const ctxArr = pinyin(run, {
      toneType: "none",
      type: "array",
      v: true
    });
    for (let i = 0; i < run.length; i++) {
      contextualReadings[startIdx + i] = normalizeSyllable(ctxArr[i] ?? "");
    }
  }

  const tokens: CharPinyinToken[] = new Array(len);
  const fullParts: string[] = [];
  const initialParts: string[] = [];

  for (let i = 0; i < len; i++) {
    const char = title[i]!;
    const lower = char.toLowerCase();
    const isHan = HAN_CHAR_RE.test(char);

    if (isHan) {
      const ctx = contextualReadings[i] ?? "";
      const poly = getCharPolyphones(char);
      const merged = ctx ? expandSyllableAliases([ctx, ...poly]) : poly;
      const initials: string[] = [];
      const seenInit = new Set<string>();
      for (const py of merged) {
        const ch0 = py[0];
        if (ch0 && !seenInit.has(ch0)) {
          seenInit.add(ch0);
          initials.push(ch0);
        }
      }

      tokens[i] = {
        index: i,
        char,
        lower,
        isHan: true,
        pinyins: merged,
        initials
      };

      if (merged[0]) {
        fullParts.push(merged[0]);
      }
      if (initials[0]) {
        initialParts.push(initials[0]);
      }
    } else {
      tokens[i] = {
        index: i,
        char,
        lower,
        isHan: false,
        pinyins: [],
        initials: []
      };
      if (/[a-z0-9]/.test(lower)) {
        fullParts.push(lower);
        initialParts.push(lower);
      }
    }
  }

  return {
    tokens,
    fullPinyin: fullParts.join(""),
    initials: initialParts.join(""),
    hasHan
  };
}

export function buildIndexedNote(record: NoteRecord, previous?: IndexedNote): IndexedNote {
  if (previous && previous.title === record.title) {
    return {
      ...record,
      titleLower: previous.titleLower,
      tokens: previous.tokens,
      fullPinyin: previous.fullPinyin,
      initials: previous.initials,
      hasHan: previous.hasHan
    };
  }

  const { tokens, fullPinyin, initials, hasHan } = tokenizeTitle(record.title);
  return {
    ...record,
    titleLower: record.title.toLowerCase(),
    tokens,
    fullPinyin,
    initials,
    hasHan
  };
}

export function clearPinyinCache(): void {
  singleCharPolyphoneCache.clear();
}
