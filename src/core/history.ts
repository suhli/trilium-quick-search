import type { PersistedRecentHistory, RecentNoteEntry } from "./types.js";

const HISTORY_SCHEMA_VERSION = 1;

export class RecentHistoryStore {
  private entries: RecentNoteEntry[] = [];

  constructor(initialEntries: RecentNoteEntry[] = []) {
    this.entries = RecentHistoryStore.normalizeEntries(initialEntries);
  }

  static normalizeEntries(entries: RecentNoteEntry[], maxEntries?: number): RecentNoteEntry[] {
    const latestByNote = new Map<string, number>();
    for (const item of entries) {
      if (!item || typeof item.noteId !== "string" || !item.noteId.trim()) {
        continue;
      }
      const ts = Number(item.lastOpenedAt);
      if (!Number.isFinite(ts) || ts <= 0) {
        continue;
      }
      const prev = latestByNote.get(item.noteId);
      if (prev === undefined || ts > prev) {
        latestByNote.set(item.noteId, ts);
      }
    }
    const sorted = Array.from(latestByNote.entries())
      .map(([noteId, lastOpenedAt]) => ({ noteId, lastOpenedAt }))
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);

    return typeof maxEntries === "number" && maxEntries > 0
      ? sorted.slice(0, maxEntries)
      : sorted;
  }

  getEntries(limit?: number): RecentNoteEntry[] {
    if (typeof limit === "number" && limit >= 0) {
      return this.entries.slice(0, limit);
    }
    return [...this.entries];
  }

  toTimestampMap(): Map<string, number> {
    const map = new Map<string, number>();
    for (const entry of this.entries) {
      map.set(entry.noteId, entry.lastOpenedAt);
    }
    return map;
  }

  recordOpen(noteId: string, timestamp: number = Date.now(), maxEntries: number = 30): boolean {
    if (!noteId || noteId === "root" || noteId.startsWith("_")) {
      return false;
    }
    const next = this.entries.filter((e) => e.noteId !== noteId);
    next.unshift({ noteId, lastOpenedAt: timestamp });
    const limit = Math.max(1, maxEntries);
    this.entries = next.slice(0, limit);
    return true;
  }

  removeNote(noteId: string): boolean {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.noteId !== noteId);
    return this.entries.length !== before;
  }

  pruneDeleted(validNoteIds: Set<string>): boolean {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => validNoteIds.has(e.noteId));
    return this.entries.length !== before;
  }

  merge(otherEntries: RecentNoteEntry[], maxEntries: number = 30): void {
    this.entries = RecentHistoryStore.normalizeEntries(
      [...this.entries, ...otherEntries],
      Math.max(1, maxEntries)
    );
  }

  clear(): void {
    this.entries = [];
  }

  serialize(): string {
    const payload: PersistedRecentHistory = {
      version: HISTORY_SCHEMA_VERSION,
      updatedAt: Date.now(),
      entries: this.entries
    };
    return JSON.stringify(payload, null, 2);
  }

  static deserialize(raw: string | null | undefined, maxEntries?: number): RecentHistoryStore {
    if (!raw || !raw.trim()) {
      return new RecentHistoryStore([]);
    }
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedRecentHistory> | RecentNoteEntry[];
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.entries)
          ? parsed.entries
          : [];
      return new RecentHistoryStore(RecentHistoryStore.normalizeEntries(list, maxEntries));
    } catch {
      return new RecentHistoryStore([]);
    }
  }
}
