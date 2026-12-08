import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import { RecentHistoryStore } from "../src/core/history.js";
import { NoteSearchIndex } from "../src/core/index-store.js";
import type { NoteRecord } from "../src/core/types.js";

function makeRecord(noteId: string, title: string, pathDisplay = "Notes"): NoteRecord {
  return {
    noteId,
    title,
    notePath: `root/${noteId}`,
    parentPathTitles: pathDisplay ? pathDisplay.split(" / ") : [],
    pathDisplay,
    iconClass: "bx bx-note",
    type: "text",
    mime: "text/html",
    isArchived: false,
    isProtected: false,
    isCloned: false,
    cloneCount: 1,
    dateModified: "2026-12-01T00:00:00.000Z"
  };
}

describe("NoteSearchIndex incremental & async lifecycle", () => {
  it("supports chunked async initialization and reuses cached tokens on unchanged titles", async () => {
    const idx = new NoteSearchIndex();
    const records: NoteRecord[] = [];
    for (let i = 0; i < 600; i++) {
      records.push(makeRecord(`n${i}`, `笔记标题${i}`));
    }

    const progressUpdates: number[] = [];
    const ok = await idx.replaceAllAsync(records, {
      chunkSize: 150,
      onProgress: ({ processed }) => progressUpdates.push(processed)
    });

    expect(ok).toBe(true);
    expect(idx.isReady).toBe(true);
    expect(idx.size).toBe(600);
    expect(progressUpdates).toEqual([150, 300, 450, 600]);

    const prevTokenRef = idx.getNote("n10")!.tokens;
    // Update path without changing title -> tokens object should be reused without recomputing pinyin
    idx.upsertNote(makeRecord("n10", "笔记标题10", "Folder / Subfolder"));
    expect(idx.getNote("n10")!.tokens).toBe(prevTokenRef);
    expect(idx.getNote("n10")!.pathDisplay).toBe("Folder / Subfolder");
  });

  it("updates index accurately on note creation, rename, and deletion", () => {
    const idx = new NoteSearchIndex();
    idx.replaceAllSync([makeRecord("n1", "旧标题")]);

    expect(idx.search("jiubiaoti", DEFAULT_CONFIG).map((r) => r.note.noteId)).toEqual(["n1"]);

    // Rename
    idx.upsertNote(makeRecord("n1", "新标题"));
    expect(idx.search("jiubiaoti", DEFAULT_CONFIG)).toEqual([]);
    expect(idx.search("xinbiaoti", DEFAULT_CONFIG).map((r) => r.note.noteId)).toEqual(["n1"]);

    // Create
    idx.upsertNote(makeRecord("n2", "周报模板"));
    expect(idx.search("zbmb", DEFAULT_CONFIG).map((r) => r.note.noteId)).toEqual(["n2"]);

    // Delete
    idx.removeNote("n2");
    expect(idx.search("zbmb", DEFAULT_CONFIG)).toEqual([]);
  });
});

describe("RecentHistoryStore persistence, deduplication & pruning", () => {
  it("deduplicates entries, sorts newest first, and enforces maxEntries", () => {
    const store = new RecentHistoryStore();
    store.recordOpen("n1", 1000, 3);
    store.recordOpen("n2", 2000, 3);
    store.recordOpen("n3", 3000, 3);
    store.recordOpen("n1", 4000, 3); // move n1 to front
    store.recordOpen("n4", 5000, 3); // evict oldest (n2)

    expect(store.getEntries()).toEqual([
      { noteId: "n4", lastOpenedAt: 5000 },
      { noteId: "n1", lastOpenedAt: 4000 },
      { noteId: "n3", lastOpenedAt: 3000 }
    ]);
  });

  it("ignores root and hidden system notes", () => {
    const store = new RecentHistoryStore();
    expect(store.recordOpen("root", 1000)).toBe(false);
    expect(store.recordOpen("_hidden", 1000)).toBe(false);
    expect(store.getEntries()).toEqual([]);
  });

  it("prunes deleted notes and round-trips cleanly through JSON serialization", () => {
    const store = new RecentHistoryStore([
      { noteId: "n1", lastOpenedAt: 1000 },
      { noteId: "n2", lastOpenedAt: 2000 },
      { noteId: "n3", lastOpenedAt: 3000 }
    ]);

    const json = store.serialize();
    const restored = RecentHistoryStore.deserialize(json);
    expect(restored.getEntries().map((e) => e.noteId)).toEqual(["n3", "n2", "n1"]);

    const pruned = restored.pruneDeleted(new Set(["n1", "n3"]));
    expect(pruned).toBe(true);
    expect(restored.getEntries().map((e) => e.noteId)).toEqual(["n3", "n1"]);
  });

  it("returns recent results respecting showRecentNotes and maxRecentNotes", () => {
    const idx = new NoteSearchIndex();
    idx.replaceAllSync([
      makeRecord("n1", "Note One"),
      makeRecord("n2", "Note Two"),
      makeRecord("n3", "Note Three")
    ]);

    const entries = [
      { noteId: "n3", lastOpenedAt: 3000 },
      { noteId: "deleted", lastOpenedAt: 2500 },
      { noteId: "n1", lastOpenedAt: 2000 },
      { noteId: "n2", lastOpenedAt: 1000 }
    ];

    const res = idx.getRecentResults(entries, { ...DEFAULT_CONFIG, maxRecentNotes: 2 });
    expect(res.map((r) => r.note.noteId)).toEqual(["n3", "n1"]);

    const hidden = idx.getRecentResults(entries, { ...DEFAULT_CONFIG, showRecentNotes: false });
    expect(hidden).toEqual([]);
  });
});
