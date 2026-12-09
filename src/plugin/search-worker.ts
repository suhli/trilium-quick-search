import { NoteSearchIndex } from "../core/index-store.js";
import { clearPinyinCache } from "../core/pinyin.js";
import type { WorkerRequest, WorkerResponse } from "./worker-protocol.js";

interface WorkerScopeLike {
  postMessage: (msg: WorkerResponse) => void;
  onmessage: ((ev: { data: WorkerRequest }) => void) | null;
}

const workerScope = (
  typeof self !== "undefined" ? self : globalThis
) as unknown as WorkerScopeLike;

const index = new NoteSearchIndex();

function post(msg: WorkerResponse): void {
  workerScope.postMessage(msg);
}

workerScope.onmessage = async (ev: { data: WorkerRequest }) => {
  const req = ev?.data;
  if (!req || typeof req !== "object") {
    return;
  }

  try {
    switch (req.type) {
      case "ping": {
        post({ id: req.id, type: "pong" });
        return;
      }

      case "replaceAll": {
        const completed = await index.replaceAllAsync(req.records, {
          chunkSize: req.chunkSize ?? 300,
          onProgress: ({ processed, total }) => {
            post({ id: req.id, type: "progress", processed, total });
          }
        });
        post({
          id: req.id,
          type: "replaceAllDone",
          completed,
          size: index.size,
          noteIds: Array.from(index.getAllNoteIds())
        });
        return;
      }

      case "upsert": {
        for (const rec of req.records) {
          index.upsertNote(rec);
        }
        post({ id: req.id, type: "mutationDone", size: index.size });
        return;
      }

      case "remove": {
        for (const noteId of req.noteIds) {
          index.removeNote(noteId);
        }
        post({ id: req.id, type: "mutationDone", size: index.size });
        return;
      }

      case "clear": {
        clearPinyinCache();
        index.clear();
        post({ id: req.id, type: "mutationDone", size: 0 });
        return;
      }

      case "search": {
        const recentMap = new Map<string, number>();
        for (const entry of req.recentEntries) {
          recentMap.set(entry.noteId, entry.lastOpenedAt);
        }
        const items = index.search(req.query, req.config, recentMap, req.now);
        post({ id: req.id, type: "results", items });
        return;
      }

      case "recent": {
        const items = index.getRecentResults(req.recentEntries, req.config);
        post({ id: req.id, type: "results", items });
        return;
      }
    }
  } catch (err) {
    post({
      id: req.id,
      type: "error",
      message: err instanceof Error ? err.message : String(err)
    });
  }
};
