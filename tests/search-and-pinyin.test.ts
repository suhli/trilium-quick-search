import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import { NoteSearchIndex } from "../src/core/index-store.js";
import { matchNoteAgainstQuery } from "../src/core/matcher.js";
import { buildIndexedNote } from "../src/core/pinyin.js";
import type { NoteRecord, QuickSearchConfig } from "../src/core/types.js";

function makeRecord(
  noteId: string,
  title: string,
  overrides: Partial<NoteRecord> = {}
): NoteRecord {
  return {
    noteId,
    title,
    notePath: `root/${noteId}`,
    parentPathTitles: ["Work"],
    pathDisplay: "Work",
    iconClass: "bx bx-note",
    type: "text",
    mime: "text/html",
    isArchived: false,
    isProtected: false,
    isCloned: false,
    cloneCount: 1,
    dateModified: "2026-12-01T00:00:00.000Z",
    ...overrides
  };
}

function extractHighlightedText(title: string, ranges: Array<{ start: number; end: number }>): string {
  return ranges.map((r) => title.slice(r.start, r.end)).join("");
}

describe("Chinese, Pinyin, Initials, Mixed & Fuzzy Search", () => {
  const wechatNote = buildIndexedNote(makeRecord("n1", "微信机器人开发"));

  it("matches all required prompt examples for '微信机器人开发' with exact highlights", () => {
    const cases: Array<{ query: string; expectedHighlight: string }> = [
      { query: "微信", expectedHighlight: "微信" },
      { query: "weixin", expectedHighlight: "微信" },
      { query: "wx", expectedHighlight: "微信" },
      { query: "wxjqr", expectedHighlight: "微信机器人" },
      { query: "weixin机器人", expectedHighlight: "微信机器人" },
      { query: "weixinjiqiren", expectedHighlight: "微信机器人" }
    ];

    for (const c of cases) {
      const res = matchNoteAgainstQuery(wechatNote, c.query, DEFAULT_CONFIG);
      expect(res, `Expected query "${c.query}" to match`).not.toBeNull();
      expect(extractHighlightedText(wechatNote.title, res!.matchRanges)).toBe(c.expectedHighlight);
    }
  });

  it("supports partial pinyin prefix while typing and mixed full-pinyin + initials", () => {
    const partial = matchNoteAgainstQuery(wechatNote, "weix", DEFAULT_CONFIG);
    expect(partial).not.toBeNull();
    expect(extractHighlightedText(wechatNote.title, partial!.matchRanges)).toBe("微信");

    const mixedPinyinInit = matchNoteAgainstQuery(wechatNote, "weixinjqr", DEFAULT_CONFIG);
    expect(mixedPinyinInit).not.toBeNull();
    expect(extractHighlightedText(wechatNote.title, mixedPinyinInit!.matchRanges)).toBe(
      "微信机器人"
    );
  });

  it("supports case-insensitive English and mixed Chinese/English/number titles", () => {
    const eng = buildIndexedNote(makeRecord("n2", "API Design Guide"));
    expect(matchNoteAgainstQuery(eng, "api", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(eng, "DESIGN", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(eng, "adg", DEFAULT_CONFIG)).not.toBeNull();

    const mixed = buildIndexedNote(makeRecord("n3", "2026年Trilium插件v2"));
    expect(matchNoteAgainstQuery(mixed, "2026", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(mixed, "trilium", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(mixed, "cj", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(mixed, "2026ntrilium", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(mixed, "triliumchajian", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(mixed, "triliumcjv2", DEFAULT_CONFIG)).not.toBeNull();
  });

  it("handles Chinese polyphones and ü/v/u aliases", () => {
    const bank = buildIndexedNote(makeRecord("n4", "重庆银行"));
    for (const q of ["chongqing", "zhongqing", "cqyh", "yinhang", "yinxing", "cqyinhang"]) {
      const m = matchNoteAgainstQuery(bank, q, DEFAULT_CONFIG);
      expect(m, `Expected polyphone query "${q}" to match 重庆银行`).not.toBeNull();
    }

    const green = buildIndexedNote(makeRecord("n5", "绿色主题"));
    expect(matchNoteAgainstQuery(green, "lvse", DEFAULT_CONFIG)).not.toBeNull();
    expect(matchNoteAgainstQuery(green, "luse", DEFAULT_CONFIG)).not.toBeNull();
  });

  it("supports fuzzy non-contiguous matching and multi-word space queries", () => {
    const fuzzy1 = matchNoteAgainstQuery(wechatNote, "wxkf", DEFAULT_CONFIG);
    expect(fuzzy1).not.toBeNull();
    expect(extractHighlightedText(wechatNote.title, fuzzy1!.matchRanges)).toBe("微信开发");

    const fuzzy2 = matchNoteAgainstQuery(wechatNote, "微开发", DEFAULT_CONFIG);
    expect(fuzzy2).not.toBeNull();
    expect(extractHighlightedText(wechatNote.title, fuzzy2!.matchRanges)).toBe("微开发");

    const multi = matchNoteAgainstQuery(wechatNote, "微信 开发", DEFAULT_CONFIG);
    expect(multi).not.toBeNull();
    expect(extractHighlightedText(wechatNote.title, multi!.matchRanges)).toBe("微信开发");
  });

  it("respects feature toggle config options", () => {
    const noInitials: QuickSearchConfig = {
      ...DEFAULT_CONFIG,
      enableInitials: false,
      enableFuzzyMatch: false
    };
    expect(matchNoteAgainstQuery(wechatNote, "wx", noInitials)).toBeNull();
    expect(matchNoteAgainstQuery(wechatNote, "weixin", noInitials)).not.toBeNull();

    const noFullPinyin: QuickSearchConfig = {
      ...DEFAULT_CONFIG,
      enableFullPinyin: false,
      enableFuzzyMatch: false
    };
    expect(matchNoteAgainstQuery(wechatNote, "weixin", noFullPinyin)).toBeNull();
    expect(matchNoteAgainstQuery(wechatNote, "wx", noFullPinyin)).not.toBeNull();

    const noMixed: QuickSearchConfig = {
      ...DEFAULT_CONFIG,
      enableMixedSearch: false,
      enableFuzzyMatch: false
    };
    expect(matchNoteAgainstQuery(wechatNote, "weixin机器人", noMixed)).toBeNull();

    const noHighlight: QuickSearchConfig = {
      ...DEFAULT_CONFIG,
      enableHighlight: false
    };
    const res = matchNoteAgainstQuery(wechatNote, "weixin", noHighlight);
    expect(res).not.toBeNull();
    expect(res!.matchRanges).toEqual([]);
  });

  it("ranks exact > prefix > substring > fuzzy, uses recency as secondary weight, and handles archived notes", () => {
    const idx = new NoteSearchIndex();
    idx.replaceAllSync([
      makeRecord("exact", "微信"),
      makeRecord("prefix", "微信机器人开发"),
      makeRecord("sub", "企业微信接入文档"),
      makeRecord("fuzzy", "微端信息同步"),
      makeRecord("arch", "微信", { isArchived: true })
    ]);

    const now = Date.now();
    const recentMap = new Map<string, number>([
      ["sub", now - 1000] // recently opened, still shouldn't beat exact literal match
    ]);

    const results = idx.search("微信", DEFAULT_CONFIG, recentMap, now);
    expect(results.map((r) => r.note.noteId)).toEqual(["exact", "prefix", "sub", "fuzzy"]);
    expect(results.some((r) => r.note.noteId === "arch")).toBe(false);

    // When includeArchived is enabled, archived note appears below active exact match
    const withArchived = idx.search(
      "微信",
      { ...DEFAULT_CONFIG, includeArchived: true },
      undefined,
      now
    );
    expect(withArchived[0]!.note.noteId).toBe("exact");
    expect(withArchived.some((r) => r.note.noteId === "arch")).toBe(true);
    const activeExactIdx = withArchived.findIndex((r) => r.note.noteId === "exact");
    const archivedExactIdx = withArchived.findIndex((r) => r.note.noteId === "arch");
    expect(activeExactIdx).toBeLessThan(archivedExactIdx);
  });

  it("uses recency to break ties between equally matching notes", () => {
    const idx = new NoteSearchIndex();
    idx.replaceAllSync([
      makeRecord("a", "项目计划A"),
      makeRecord("b", "项目计划B")
    ]);

    const now = Date.now();
    const recentMap = new Map<string, number>([["b", now - 5000]]);
    const results = idx.search("xmjh", DEFAULT_CONFIG, recentMap, now);
    expect(results.map((r) => r.note.noteId)).toEqual(["b", "a"]);
  });
});
