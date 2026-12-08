import { DEFAULT_CONFIG, parseConfigFromAttributes } from "../core/config.js";
import { LOCAL_STORAGE_HISTORY_KEY, PLUGIN_ID, PLUGIN_VERSION } from "../core/constants.js";
import { RecentHistoryStore } from "../core/history.js";
import { NoteSearchIndex } from "../core/index-store.js";
import { clearPinyinCache } from "../core/pinyin.js";
import { compareSemver } from "../core/semver.js";
import type { QuickSearchConfig, SearchResultItem } from "../core/types.js";
import {
  fetchBackendConfigOnly,
  fetchBackendSnapshot,
  fetchNotesByIds,
  saveHistoryToBackend
} from "./backend-bridge.js";
import { getUiStrings, isMacPlatform, resolveLocale } from "./i18n.js";
import { QuickSearchModal, type OpenTargetMode } from "./modal.js";
import type {
  TriliumFNote,
  TriliumFrontendApi,
  TriliumLoadResults,
  TriliumNoteContext,
  QuickSearchPublicController
} from "./trilium-api.js";

class QuickSearchController {
  private readonly frontendApi: TriliumFrontendApi;
  readonly instanceId: string;
  readonly version = PLUGIN_VERSION;

  private readonly index = new NoteSearchIndex();
  private history: RecentHistoryStore;
  private config: QuickSearchConfig = { ...DEFAULT_CONFIG };
  private modal: QuickSearchModal;

  private configNoteId: string | null = null;
  private historyNoteId: string | null = null;
  private pluginRootNoteId: string | null = null;
  private duplicateInstallCount = 1;

  private progressProcessed = 0;
  private progressTotal = 0;
  private errorMessage: string | null = null;
  private disposed = false;

  private initPromise: Promise<void> | null = null;
  private historySaveTimer: ReturnType<typeof setTimeout> | null = null;
  private incrementalRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private fullRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingNoteIds = new Set<string>();
  private lastRecordedNoteId: string | null = null;
  private lastRecordedAt = 0;

  constructor(frontendApi: TriliumFrontendApi) {
    this.frontendApi = frontendApi;
    this.instanceId = `${PLUGIN_ID}:${PLUGIN_VERSION}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    this.history = this.loadLocalStorageHistory();

    this.modal = new QuickSearchModal({
      getConfig: () => this.config,
      getState: () => ({
        isReady: this.index.isReady,
        isBuilding: this.index.isBuilding,
        progressProcessed: this.progressProcessed,
        progressTotal: this.progressTotal,
        indexedCount: this.index.size,
        errorMessage: this.errorMessage,
        duplicateInstallCount: this.duplicateInstallCount
      }),
      queryItems: (query) => this.queryItems(query),
      onOpenNote: (item, mode) => this.openNote(item, mode),
      onRebuildIndex: () => this.rebuildIndex(),
      onClearHistory: () => this.clearHistory(),
      onRetryInit: () => this.initializeIndex(true)
    });

    // Record the currently active note on startup if available
    try {
      const active = this.frontendApi.getActiveContextNote?.();
      if (active?.noteId) {
        this.recordActiveNote(active.noteId);
      }
    } catch {
      // ignore
    }
  }

  private getStrings() {
    return getUiStrings(resolveLocale(this.config.language), isMacPlatform());
  }

  private loadLocalStorageHistory(): RecentHistoryStore {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(LOCAL_STORAGE_HISTORY_KEY);
        return RecentHistoryStore.deserialize(raw, this.config.maxRecentNotes);
      }
    } catch {
      // ignore storage errors
    }
    return new RecentHistoryStore([]);
  }

  private saveLocalStorageHistory(): void {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(LOCAL_STORAGE_HISTORY_KEY, this.history.serialize());
      }
    } catch {
      // ignore storage errors
    }
  }

  private schedulePersistHistory(): void {
    this.saveLocalStorageHistory();
    if (this.disposed) {
      return;
    }
    if (this.historySaveTimer) {
      clearTimeout(this.historySaveTimer);
    }
    this.historySaveTimer = setTimeout(() => {
      this.historySaveTimer = null;
      if (this.disposed) {
        return;
      }
      void saveHistoryToBackend(
        this.frontendApi,
        this.historyNoteId,
        this.pluginRootNoteId,
        this.history.serialize()
      )
        .then((savedId) => {
          if (savedId) {
            this.historyNoteId = savedId;
          }
        })
        .catch(() => {
          // keep localStorage copy; do not disrupt user workflow
        });
    }, 2000);
  }

  recordActiveNote(noteId: string | null | undefined): void {
    if (this.disposed || !noteId) {
      return;
    }
    const now = Date.now();
    // Deduplicate rapid duplicate activation callbacks for the same note
    if (this.lastRecordedNoteId === noteId && now - this.lastRecordedAt < 500) {
      return;
    }
    this.lastRecordedNoteId = noteId;
    this.lastRecordedAt = now;

    if (this.history.recordOpen(noteId, now, this.config.maxRecentNotes)) {
      this.schedulePersistHistory();
    }
  }

  private async tryMergeNativeRecentNotes(): Promise<void> {
    // Defensive feature detection: if a future TriliumNext version exposes a public
    // frontend API for native recent notes, merge it cleanly without touching SQLite.
    if (typeof this.frontendApi.getRecentNotes !== "function") {
      return;
    }
    try {
      const nativeList = await this.frontendApi.getRecentNotes();
      if (!Array.isArray(nativeList) || nativeList.length === 0) {
        return;
      }
      const mapped = nativeList
        .map((item) => {
          const ts =
            typeof item.lastOpenedAt === "number"
              ? item.lastOpenedAt
              : item.utcDateCreated
                ? Date.parse(item.utcDateCreated)
                : 0;
          return { noteId: item.noteId, lastOpenedAt: ts };
        })
        .filter((e) => e.noteId && Number.isFinite(e.lastOpenedAt) && e.lastOpenedAt > 0);
      if (mapped.length > 0) {
        this.history.merge(mapped, this.config.maxRecentNotes);
      }
    } catch {
      // ignore if unsupported
    }
  }

  async initializeIndex(force: boolean = false): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (this.initPromise && !force) {
      return this.initPromise;
    }

    const run = async () => {
      this.errorMessage = null;
      this.progressProcessed = 0;
      this.progressTotal = 0;
      if (this.modal.isOpen) {
        this.modal.refresh();
      }

      try {
        const snapshot = await fetchBackendSnapshot(this.frontendApi);
        if (this.disposed) {
          return;
        }

        this.config = parseConfigFromAttributes(snapshot.configAttrs);
        this.configNoteId = snapshot.configNoteId;
        this.historyNoteId = snapshot.historyNoteId;
        this.pluginRootNoteId = snapshot.pluginRootNoteId;
        this.duplicateInstallCount = snapshot.duplicateInstallCount;

        if (snapshot.historyJson) {
          const remoteHistory = RecentHistoryStore.deserialize(
            snapshot.historyJson,
            this.config.maxRecentNotes
          );
          this.history.merge(remoteHistory.getEntries(), this.config.maxRecentNotes);
        }

        await this.tryMergeNativeRecentNotes();

        this.progressTotal = snapshot.notes.length;
        const completed = await this.index.replaceAllAsync(snapshot.notes, {
          chunkSize: 250,
          onProgress: ({ processed, total }) => {
            this.progressProcessed = processed;
            this.progressTotal = total;
            if (this.modal.isOpen) {
              this.modal.refresh();
            }
          }
        });

        if (completed && !this.disposed) {
          const validIds = this.index.getAllNoteIds();
          if (this.history.pruneDeleted(validIds)) {
            this.schedulePersistHistory();
          } else {
            this.saveLocalStorageHistory();
          }
        }
      } catch (err) {
        this.errorMessage = err instanceof Error ? err.message : String(err);
      } finally {
        this.initPromise = null;
        if (this.modal.isOpen) {
          this.modal.refresh();
        }
      }
    };

    this.initPromise = run();
    return this.initPromise;
  }

  open(): void {
    if (this.disposed) {
      return;
    }
    this.modal.open();
    if (!this.index.isReady && !this.initPromise) {
      void this.initializeIndex(false);
    }
  }

  close(): void {
    this.modal.close(true);
  }

  toggle(): void {
    if (this.modal.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  async rebuildIndex(): Promise<void> {
    if (this.disposed) {
      return;
    }
    clearPinyinCache();
    this.index.clear();
    await this.initializeIndex(true);
    const strings = this.getStrings();
    if (!this.errorMessage) {
      this.frontendApi.showMessage(strings.rebuildIndexDone(this.index.size));
    }
  }

  async clearHistory(): Promise<void> {
    if (this.disposed) {
      return;
    }
    if (this.historySaveTimer) {
      clearTimeout(this.historySaveTimer);
      this.historySaveTimer = null;
    }
    this.history.clear();
    this.saveLocalStorageHistory();
    try {
      await saveHistoryToBackend(
        this.frontendApi,
        this.historyNoteId,
        this.pluginRootNoteId,
        this.history.serialize()
      );
    } catch {
      // ignore backend failure; local history is cleared
    }
    const strings = this.getStrings();
    this.frontendApi.showMessage(strings.clearHistoryDone);
    if (this.modal.isOpen) {
      this.modal.refresh();
    }
  }

  async reloadConfig(): Promise<void> {
    if (this.disposed) {
      return;
    }
    try {
      const res = await fetchBackendConfigOnly(this.frontendApi, this.configNoteId);
      this.configNoteId = res.configNoteId;
      this.config = parseConfigFromAttributes(res.configAttrs);
      if (this.modal.isOpen) {
        this.modal.refresh();
      }
    } catch {
      // ignore transient reload errors
    }
  }

  handleEntitiesReloaded(loadResults: TriliumLoadResults | null | undefined): void {
    if (this.disposed || !loadResults) {
      return;
    }

    const noteRows = typeof loadResults.getNoteRows === "function" ? loadResults.getNoteRows() : [];
    const branchRows =
      typeof loadResults.getBranchRows === "function" ? loadResults.getBranchRows() : [];
    const attrRows =
      typeof loadResults.getAttributeRows === "function" ? loadResults.getAttributeRows() : [];

    // 1. Live config reload if Quick Search Config note or its attributes changed
    const configTouched =
      (this.configNoteId &&
        typeof loadResults.isNoteReloaded === "function" &&
        loadResults.isNoteReloaded(this.configNoteId)) ||
      attrRows.some((row) => row.noteId && row.noteId === this.configNoteId) ||
      noteRows.some((row) => row.noteId && row.noteId === this.configNoteId);

    if (configTouched) {
      void this.reloadConfig();
    }

    // If index has not been lazily built yet, no need to update it now.
    if (!this.index.isReady) {
      return;
    }

    // 2. Ignore our own history note updates to avoid self-refresh loops
    const relevantNoteIds = new Set<string>();
    for (const row of noteRows) {
      if (!row.noteId || row.noteId === this.historyNoteId || row.noteId.startsWith("_")) {
        continue;
      }
      relevantNoteIds.add(row.noteId);
    }
    for (const row of attrRows) {
      if (
        row.noteId &&
        row.noteId !== this.historyNoteId &&
        !row.noteId.startsWith("_") &&
        (row.name === "iconClass" || row.name === "archived")
      ) {
        relevantNoteIds.add(row.noteId);
      }
    }

    // Branch changes (move / clone / delete / sync subtree) can change descendant pathDisplay
    if (branchRows.length > 0 || relevantNoteIds.size > 25) {
      this.scheduleFullRefresh();
      return;
    }

    if (relevantNoteIds.size > 0) {
      for (const id of relevantNoteIds) {
        this.pendingNoteIds.add(id);
      }
      this.scheduleIncrementalRefresh();
    }
  }

  private scheduleIncrementalRefresh(): void {
    if (this.incrementalRefreshTimer) {
      clearTimeout(this.incrementalRefreshTimer);
    }
    this.incrementalRefreshTimer = setTimeout(() => {
      this.incrementalRefreshTimer = null;
      if (this.disposed || this.pendingNoteIds.size === 0) {
        return;
      }
      const ids = Array.from(this.pendingNoteIds);
      this.pendingNoteIds.clear();

      void fetchNotesByIds(this.frontendApi, ids)
        .then(({ updated, removedIds }) => {
          if (this.disposed) {
            return;
          }
          let historyChanged = false;
          for (const rec of updated) {
            this.index.upsertNote(rec);
          }
          for (const removedId of removedIds) {
            this.index.removeNote(removedId);
            if (this.history.removeNote(removedId)) {
              historyChanged = true;
            }
          }
          if (historyChanged) {
            this.schedulePersistHistory();
          }
          if (this.modal.isOpen) {
            this.modal.refresh();
          }
        })
        .catch(() => {
          // fallback to full refresh on error
          this.scheduleFullRefresh();
        });
    }, 250);
  }

  private scheduleFullRefresh(): void {
    if (this.fullRefreshTimer) {
      clearTimeout(this.fullRefreshTimer);
    }
    this.fullRefreshTimer = setTimeout(() => {
      this.fullRefreshTimer = null;
      if (!this.disposed) {
        void this.initializeIndex(true);
      }
    }, 600);
  }

  private queryItems(query: string): SearchResultItem[] {
    if (!query.trim()) {
      return this.index.getRecentResults(this.history.getEntries(), this.config);
    }
    return this.index.search(query, this.config, this.history.toTimestampMap());
  }

  private async openNote(item: SearchResultItem, mode: OpenTargetMode): Promise<void> {
    const targetPath = item.note.notePath || item.note.noteId;
    try {
      if (mode === "current") {
        await this.frontendApi.activateNote(targetPath);
      } else if (mode === "new-tab") {
        await this.frontendApi.openTabWithNote(targetPath, true);
      } else {
        await this.frontendApi.openTabWithNote(targetPath, false);
      }
      this.recordActiveNote(item.note.noteId);
    } catch (err) {
      const msg = `${this.getStrings().openErrorPrefix}${err instanceof Error ? err.message : String(err)}`;
      if (typeof this.frontendApi.showError === "function") {
        this.frontendApi.showError(msg);
      } else {
        this.frontendApi.showMessage(msg);
      }
    }
  }

  toPublicController(): QuickSearchPublicController {
    return {
      version: this.version,
      instanceId: this.instanceId,
      open: () => this.open(),
      close: () => this.close(),
      toggle: () => this.toggle(),
      rebuildIndex: () => this.rebuildIndex(),
      clearHistory: () => this.clearHistory(),
      reloadConfig: () => this.reloadConfig(),
      getStatus: () => ({
        version: this.version,
        indexedCount: this.index.size,
        isReady: this.index.isReady,
        isBuilding: this.index.isBuilding,
        recentCount: this.history.getEntries().length,
        duplicateInstallCount: this.duplicateInstallCount
      }),
      dispose: () => this.dispose()
    };
  }

  dispose(): void {
    this.disposed = true;
    this.modal.close(false);
    if (this.historySaveTimer) {
      clearTimeout(this.historySaveTimer);
      this.historySaveTimer = null;
    }
    if (this.incrementalRefreshTimer) {
      clearTimeout(this.incrementalRefreshTimer);
      this.incrementalRefreshTimer = null;
    }
    if (this.fullRefreshTimer) {
      clearTimeout(this.fullRefreshTimer);
      this.fullRefreshTimer = null;
    }
    if (window.__triliumQuickSearch?.instanceId === this.instanceId) {
      delete window.__triliumQuickSearch;
    }
  }
}

function registerController(frontendApi: TriliumFrontendApi): QuickSearchController | null {
  const existing = window.__triliumQuickSearch;
  if (existing) {
    // Only take over if this runtime is strictly newer than the active singleton
    if (compareSemver(PLUGIN_VERSION, existing.version) <= 0) {
      return null;
    }
    try {
      existing.dispose();
    } catch {
      // ignore
    }
  }

  const controller = new QuickSearchController(frontendApi);
  window.__triliumQuickSearch = controller.toPublicController();
  return controller;
}

// Entry point executed by TriliumNext #widget loader (CJS module.exports)
const frontendApi = (
  typeof api !== "undefined" ? api : (globalThis as unknown as { api?: TriliumFrontendApi }).api
) as TriliumFrontendApi | undefined;

if (frontendApi && typeof frontendApi.NoteContextAwareWidget === "function") {
  const activeController = registerController(frontendApi);

  class TriliumQuickSearchWidget extends frontendApi.NoteContextAwareWidget {
    private readonly controller: QuickSearchController | null;

    constructor() {
      super();
      this.controller = activeController;
      if (typeof this.contentSized === "function") {
        this.contentSized();
      }
    }

    get parentWidget(): string {
      return "center-pane";
    }

    get position(): number {
      return 1000;
    }

    isEnabled(): boolean {
      return Boolean(this.controller);
    }

    doRender() {
      const container = document.createElement("div");
      container.className = "tqs-widget-host";
      container.style.display = "none";
      const jq =
        typeof $ === "function"
          ? $
          : (globalThis as unknown as { $?: (el: HTMLElement) => unknown }).$;
      this.$widget = (typeof jq === "function" ? jq(container) : container) as typeof this.$widget;
      return this.$widget;
    }

    async refreshWithNote(note: TriliumFNote): Promise<void> {
      if (this.controller && note?.noteId) {
        this.controller.recordActiveNote(note.noteId);
      }
    }

    async noteSwitchedAndActivatedEvent(payload: {
      noteContext?: TriliumNoteContext | null;
      notePath?: string | null;
    }): Promise<void> {
      if (!this.controller) {
        return;
      }
      const noteId =
        payload?.noteContext?.noteId ||
        payload?.noteContext?.note?.noteId ||
        (payload?.notePath ? payload.notePath.split("/").pop() : null);
      if (noteId) {
        this.controller.recordActiveNote(noteId);
      }
    }

    async activeContextChangedEvent(payload: {
      noteContext?: TriliumNoteContext | null;
    }): Promise<void> {
      if (!this.controller) {
        return;
      }
      const noteId = payload?.noteContext?.noteId || payload?.noteContext?.note?.noteId;
      if (noteId) {
        this.controller.recordActiveNote(noteId);
      }
    }

    async entitiesReloadedEvent(payload: {
      loadResults?: TriliumLoadResults | null;
    }): Promise<void> {
      if (this.controller && payload?.loadResults) {
        this.controller.handleEntitiesReloaded(payload.loadResults);
      }
    }
  }

  // Export widget instance for Trilium's #widget loader
  if (typeof module !== "undefined" && module.exports) {
    module.exports = new TriliumQuickSearchWidget();
  }
}
