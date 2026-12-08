import { matchNoteAgainstQuery } from "./matcher.js";
import { buildIndexedNote } from "./pinyin.js";
import type {
  IndexedNote,
  NoteRecord,
  QuickSearchConfig,
  RecentNoteEntry,
  SearchResultItem
} from "./types.js";

export interface IndexProgress {
  processed: number;
  total: number;
}

export class NoteSearchIndex {
  private notes = new Map<string, IndexedNote>();
  private ready = false;
  private building = false;
  private version = 0;

  get size(): number {
    return this.notes.size;
  }

  get isReady(): boolean {
    return this.ready;
  }

  get isBuilding(): boolean {
    return this.building;
  }

  getNote(noteId: string): IndexedNote | undefined {
    return this.notes.get(noteId);
  }

  getAllNoteIds(): Set<string> {
    return new Set(this.notes.keys());
  }

  /**
   * Synchronous full rebuild/replacement. Reuses cached pinyin tokens for unchanged titles.
   */
  replaceAllSync(records: NoteRecord[]): void {
    this.version += 1;
    const next = new Map<string, IndexedNote>();
    for (const record of records) {
      const prev = this.notes.get(record.noteId);
      next.set(record.noteId, buildIndexedNote(record, prev));
    }
    this.notes = next;
    this.ready = true;
    this.building = false;
  }

  /**
   * Non-blocking chunked indexing so large knowledge bases do not freeze the UI thread.
   */
  async replaceAllAsync(
    records: NoteRecord[],
    options?: {
      chunkSize?: number;
      onProgress?: (progress: IndexProgress) => void;
    }
  ): Promise<boolean> {
    const buildId = ++this.version;
    this.building = true;
    const chunkSize = Math.max(50, options?.chunkSize ?? 250);
    const total = records.length;
    const next = new Map<string, IndexedNote>();

    for (let i = 0; i < total; i += chunkSize) {
      if (this.version !== buildId) {
        return false; // superseded by a newer build
      }
      const end = Math.min(total, i + chunkSize);
      for (let j = i; j < end; j++) {
        const record = records[j]!;
        const prev = this.notes.get(record.noteId);
        next.set(record.noteId, buildIndexedNote(record, prev));
      }
      options?.onProgress?.({ processed: end, total });

      if (end < total) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }

    if (this.version !== buildId) {
      return false;
    }

    this.notes = next;
    this.ready = true;
    this.building = false;
    return true;
  }

  upsertNote(record: NoteRecord): void {
    const prev = this.notes.get(record.noteId);
    this.notes.set(record.noteId, buildIndexedNote(record, prev));
  }

  removeNote(noteId: string): boolean {
    return this.notes.delete(noteId);
  }

  clear(): void {
    this.version += 1;
    this.notes.clear();
    this.ready = false;
    this.building = false;
  }

  search(
    query: string,
    config: QuickSearchConfig,
    recentMap?: Map<string, number>,
    now: number = Date.now()
  ): SearchResultItem[] {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    const results: SearchResultItem[] = [];
    for (const note of this.notes.values()) {
      if (!config.includeArchived && note.isArchived) {
        continue;
      }
      const lastOpenedAt = recentMap?.get(note.noteId);
      const matched = matchNoteAgainstQuery(note, trimmed, config, lastOpenedAt, now);
      if (matched) {
        results.push(matched);
      }
    }

    results.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      const aRecent = a.lastOpenedAt ?? 0;
      const bRecent = b.lastOpenedAt ?? 0;
      if (bRecent !== aRecent) {
        return bRecent - aRecent;
      }
      return a.note.title.localeCompare(b.note.title);
    });

    return results.slice(0, config.maxResults);
  }

  getRecentResults(
    recentEntries: RecentNoteEntry[],
    config: QuickSearchConfig
  ): SearchResultItem[] {
    if (!config.showRecentNotes) {
      return [];
    }
    const items: SearchResultItem[] = [];
    const limit = Math.min(config.maxRecentNotes, config.maxResults);

    for (const entry of recentEntries) {
      if (items.length >= limit) {
        break;
      }
      const note = this.notes.get(entry.noteId);
      if (!note) {
        continue;
      }
      if (!config.includeArchived && note.isArchived) {
        continue;
      }
      items.push({
        note,
        score: entry.lastOpenedAt,
        matchType: "recent",
        matchIndices: [],
        matchRanges: [],
        lastOpenedAt: entry.lastOpenedAt
      });
    }

    return items;
  }
}
