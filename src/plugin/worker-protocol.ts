import type {
  NoteRecord,
  QuickSearchConfig,
  RecentNoteEntry,
  SearchResultItem
} from "../core/types.js";

export type WorkerRequest =
  | { id: number; type: "ping" }
  | { id: number; type: "replaceAll"; records: NoteRecord[]; chunkSize?: number }
  | { id: number; type: "upsert"; records: NoteRecord[] }
  | { id: number; type: "remove"; noteIds: string[] }
  | { id: number; type: "clear" }
  | {
      id: number;
      type: "search";
      query: string;
      config: QuickSearchConfig;
      recentEntries: RecentNoteEntry[];
      now: number;
    }
  | {
      id: number;
      type: "recent";
      config: QuickSearchConfig;
      recentEntries: RecentNoteEntry[];
    };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type WorkerRequestPayload = DistributiveOmit<WorkerRequest, "id">;

export type WorkerResponse =
  | { id: number; type: "pong" }
  | { id: number; type: "progress"; processed: number; total: number }
  | { id: number; type: "replaceAllDone"; completed: boolean; size: number; noteIds: string[] }
  | { id: number; type: "mutationDone"; size: number }
  | { id: number; type: "results"; items: SearchResultItem[] }
  | { id: number; type: "error"; message: string };
