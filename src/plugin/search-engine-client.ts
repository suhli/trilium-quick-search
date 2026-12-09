import type {
  NoteRecord,
  QuickSearchConfig,
  RecentNoteEntry,
  SearchResultItem
} from "../core/types.js";
import type { WorkerRequest, WorkerRequestPayload, WorkerResponse } from "./worker-protocol.js";

interface Transport {
  mode: "web-worker" | "inline-fallback";
  postMessage: (req: WorkerRequest) => void;
  terminate: () => void;
}

interface PendingCall {
  resolve: (res: WorkerResponse) => void;
  reject: (err: Error) => void;
  onProgress?: (processed: number, total: number) => void;
}

/**
 * Multi-threaded frontend search engine client backed by an inline Blob Web Worker.
 *
 * - Runs `pinyin-pro` tokenization, title indexing, and search on a dedicated background OS thread
 *   without touching Trilium's main UI thread or requiring backend scripting.
 * - Lazily initialized on first use so Trilium startup incurs zero worker or dictionary cost.
 * - Automatically falls back to executing the exact same worker bundle in-process (chunked async)
 *   if `Worker` or `blob:` URLs are blocked by a strict CSP or unsupported environment.
 */
export class SearchEngineClient {
  private readonly workerCode: string;
  private transport: Transport | null = null;
  private initPromise: Promise<Transport> | null = null;
  private nextRequestId = 1;
  private pending = new Map<number, PendingCall>();

  private indexedCount = 0;
  private ready = false;
  private building = false;
  private disposed = false;

  constructor(workerCode: string) {
    this.workerCode = workerCode;
  }

  get size(): number {
    return this.indexedCount;
  }

  get isReady(): boolean {
    return this.ready;
  }

  get isBuilding(): boolean {
    return this.building;
  }

  get mode(): "web-worker" | "inline-fallback" | "uninitialized" {
    return this.transport?.mode ?? "uninitialized";
  }

  private handleMessage(msg: WorkerResponse): void {
    const call = this.pending.get(msg.id);
    if (!call) {
      return;
    }
    if (msg.type === "progress") {
      call.onProgress?.(msg.processed, msg.total);
      return;
    }
    this.pending.delete(msg.id);
    if (msg.type === "error") {
      call.reject(new Error(msg.message));
    } else {
      call.resolve(msg);
    }
  }

  private tryCreateWebWorker(): Promise<Transport> {
    return new Promise<Transport>((resolve, reject) => {
      if (
        typeof Worker === "undefined" ||
        typeof Blob === "undefined" ||
        typeof URL === "undefined" ||
        typeof URL.createObjectURL !== "function"
      ) {
        reject(new Error("Web Worker API unavailable"));
        return;
      }

      let blobUrl: string | null = null;
      let worker: Worker | null = null;
      let settled = false;

      const fail = (reason: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timer);
        if (worker) {
          try {
            worker.terminate();
          } catch {
            // ignore
          }
        }
        if (blobUrl) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // ignore
          }
        }
        reject(reason instanceof Error ? reason : new Error(String(reason)));
      };

      const timer = setTimeout(() => fail(new Error("Web Worker handshake timed out")), 1200);

      try {
        const blob = new Blob([this.workerCode], { type: "text/javascript" });
        blobUrl = URL.createObjectURL(blob);
        worker = new Worker(blobUrl);
      } catch (err) {
        fail(err);
        return;
      }

      const pingId = this.nextRequestId++;

      worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        if (!settled && msg && msg.id === pingId && msg.type === "pong") {
          settled = true;
          clearTimeout(timer);
          if (blobUrl) {
            try {
              URL.revokeObjectURL(blobUrl);
            } catch {
              // ignore
            }
            blobUrl = null;
          }
          const activeWorker = worker!;
          activeWorker.onmessage = (mEv: MessageEvent<WorkerResponse>) => {
            this.handleMessage(mEv.data);
          };
          activeWorker.onerror = () => {
            // If worker crashes later, reset transport so next call re-initializes cleanly.
            this.resetTransport(new Error("Search worker crashed"));
          };
          resolve({
            mode: "web-worker",
            postMessage: (req) => activeWorker.postMessage(req),
            terminate: () => activeWorker.terminate()
          });
          return;
        }
        if (settled) {
          this.handleMessage(msg);
        }
      };

      worker.onerror = (err) => {
        fail(new Error(err?.message || "Web Worker blocked or failed to start"));
      };

      worker.postMessage({ id: pingId, type: "ping" } satisfies WorkerRequest);
    });
  }

  private createInlineFallbackTransport(): Transport {
    let terminated = false;
    const mockSelf: {
      postMessage: (msg: WorkerResponse) => void;
      onmessage: ((ev: { data: WorkerRequest }) => void) | null;
    } = {
      postMessage: (msg: WorkerResponse) => {
        if (!terminated) {
          this.handleMessage(msg);
        }
      },
      onmessage: null
    };

    const boot = new Function("self", this.workerCode);
    boot(mockSelf);

    return {
      mode: "inline-fallback",
      postMessage: (req) => {
        if (terminated || !mockSelf.onmessage) {
          return;
        }
        // Dispatch asynchronously on next microtask/macrotask to mirror Worker semantics
        queueMicrotask(() => {
          if (!terminated && mockSelf.onmessage) {
            mockSelf.onmessage({ data: req });
          }
        });
      },
      terminate: () => {
        terminated = true;
        mockSelf.onmessage = null;
      }
    };
  }

  private resetTransport(err: Error): void {
    const old = this.transport;
    this.transport = null;
    this.initPromise = null;
    if (old) {
      try {
        old.terminate();
      } catch {
        // ignore
      }
    }
    for (const [, call] of this.pending) {
      call.reject(err);
    }
    this.pending.clear();
  }

  private async ensureTransport(): Promise<Transport> {
    if (this.disposed) {
      throw new Error("SearchEngineClient has been disposed");
    }
    if (this.transport) {
      return this.transport;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        const ww = await this.tryCreateWebWorker();
        if (this.disposed) {
          ww.terminate();
          throw new Error("SearchEngineClient has been disposed");
        }
        this.transport = ww;
        return ww;
      } catch {
        if (this.disposed) {
          throw new Error("SearchEngineClient has been disposed");
        }
        const fallback = this.createInlineFallbackTransport();
        this.transport = fallback;
        return fallback;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private async call(
    payload: WorkerRequestPayload,
    onProgress?: (processed: number, total: number) => void
  ): Promise<WorkerResponse> {
    const transport = await this.ensureTransport();
    const id = this.nextRequestId++;
    const req = { ...payload, id } as WorkerRequest;

    return new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onProgress });
      try {
        transport.postMessage(req);
      } catch (err) {
        this.pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async replaceAll(
    records: NoteRecord[],
    options?: {
      chunkSize?: number;
      onProgress?: (progress: { processed: number; total: number }) => void;
    }
  ): Promise<{ completed: boolean; size: number; noteIds: string[] }> {
    this.building = true;
    try {
      const res = await this.call(
        { type: "replaceAll", records, chunkSize: options?.chunkSize ?? 300 },
        options?.onProgress
          ? (processed, total) => options.onProgress!({ processed, total })
          : undefined
      );
      if (res.type === "replaceAllDone") {
        this.indexedCount = res.size;
        if (res.completed) {
          this.ready = true;
          this.building = false;
        }
        return { completed: res.completed, size: res.size, noteIds: res.noteIds };
      }
      throw new Error(`Unexpected worker response: ${res.type}`);
    } catch (err) {
      this.building = false;
      throw err;
    }
  }

  async upsertNotes(records: NoteRecord[]): Promise<void> {
    if (records.length === 0) {
      return;
    }
    const res = await this.call({ type: "upsert", records });
    if (res.type === "mutationDone") {
      this.indexedCount = res.size;
    }
  }

  async removeNotes(noteIds: string[]): Promise<void> {
    if (noteIds.length === 0) {
      return;
    }
    const res = await this.call({ type: "remove", noteIds });
    if (res.type === "mutationDone") {
      this.indexedCount = res.size;
    }
  }

  async clear(): Promise<void> {
    this.ready = false;
    this.building = false;
    this.indexedCount = 0;
    if (!this.transport) {
      return;
    }
    await this.call({ type: "clear" });
  }

  async search(
    query: string,
    config: QuickSearchConfig,
    recentEntries: RecentNoteEntry[],
    now: number = Date.now()
  ): Promise<SearchResultItem[]> {
    if (!this.ready) {
      return [];
    }
    const res = await this.call({
      type: "search",
      query,
      config,
      recentEntries,
      now
    });
    return res.type === "results" ? res.items : [];
  }

  async getRecentResults(
    recentEntries: RecentNoteEntry[],
    config: QuickSearchConfig
  ): Promise<SearchResultItem[]> {
    if (!this.ready || !config.showRecentNotes) {
      return [];
    }
    const res = await this.call({
      type: "recent",
      config,
      recentEntries
    });
    return res.type === "results" ? res.items : [];
  }

  dispose(): void {
    this.disposed = true;
    this.ready = false;
    this.building = false;
    this.resetTransport(new Error("SearchEngineClient disposed"));
  }
}
