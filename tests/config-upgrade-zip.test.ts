import { describe, expect, it } from "vitest";
import { buildTriliumZipPackage } from "../scripts/zip-manifest.js";
import { CONFIG_PROMOTED_ATTRIBUTES, DEFAULT_CONFIG, parseConfigFromAttributes } from "../src/core/config.js";
import { PLUGIN_ID, PLUGIN_ROLES, TARGET_TRILIUM_VERSION } from "../src/core/constants.js";
import { RecentHistoryStore } from "../src/core/history.js";
import { buildUpgradePlan } from "../src/core/upgrade-planner.js";
import { fetchBackendSnapshot } from "../src/plugin/backend-bridge.js";
import {
  detectExistingQuickSearchLauncher,
  fetchFrontendSnapshot
} from "../src/plugin/frontend-bridge.js";
import type { TriliumBNote, TriliumFNote, TriliumFrontendApi } from "../src/plugin/trilium-api.js";

describe("Config attribute parsing", () => {
  it("falls back to defaults and clamps numeric ranges safely", () => {
    const parsed = parseConfigFromAttributes({});
    expect(parsed).toEqual(DEFAULT_CONFIG);

    const custom = parseConfigFromAttributes({
      enableFullPinyin: "false",
      enableInitials: "true",
      enableMixedSearch: "0",
      enableFuzzyMatch: "no",
      showRecentNotes: "false",
      showNotePath: "false",
      enableHighlight: "false",
      maxResults: "9999",
      maxRecentNotes: "-5",
      includeArchived: "true",
      language: "en"
    });

    expect(custom).toEqual({
      enableFullPinyin: false,
      enableInitials: true,
      enableMixedSearch: false,
      enableFuzzyMatch: false,
      showRecentNotes: false,
      showNotePath: false,
      enableHighlight: false,
      maxResults: 500,
      maxRecentNotes: 1,
      includeArchived: true,
      language: "en"
    });
  });
});

describe("Idempotent setup and upgrade planner", () => {
  it("preserves user config, merges history, keeps custom launcher, and cleans duplicates on upgrade", () => {
    const oldHistory = new RecentHistoryStore([
      { noteId: "noteA", lastOpenedAt: 1000 },
      { noteId: "noteB", lastOpenedAt: 2000 }
    ]).serialize();

    const newHistory = new RecentHistoryStore([
      { noteId: "noteB", lastOpenedAt: 3000 },
      { noteId: "noteC", lastOpenedAt: 4000 }
    ]).serialize();

    const plan = buildUpgradePlan(
      [
        {
          rootNoteId: "oldRoot",
          version: "0.1.0",
          utcDateCreated: "2026-01-01T00:00:00.000Z",
          configNoteId: "oldConfig",
          configValues: {
            maxResults: "80",
            enableFuzzyMatch: "false",
            language: "en"
          },
          historyNoteId: "oldHist",
          historyJson: oldHistory,
          launcherActionNoteId: "oldAction",
          runtimeNoteId: "oldRuntime"
        },
        {
          rootNoteId: "newRoot",
          version: "0.2.0",
          utcDateCreated: "2026-06-01T00:00:00.000Z",
          configNoteId: "newConfig",
          configValues: {
            maxResults: "50",
            enableFuzzyMatch: "true",
            language: "auto"
          },
          historyNoteId: "newHist",
          historyJson: newHistory,
          launcherActionNoteId: "newAction",
          runtimeNoteId: "newRuntime"
        }
      ],
      [
        {
          noteId: "launcher1",
          title: "My Quick Search",
          keyboardShortcut: "alt+k",
          iconClass: "bx bx-rocket",
          isVisible: true,
          scriptNoteId: "oldAction"
        },
        {
          noteId: "launcherDup",
          title: "Duplicate",
          keyboardShortcut: null,
          iconClass: null,
          isVisible: false,
          scriptNoteId: "oldAction"
        }
      ]
    );

    expect(plan).not.toBeNull();
    expect(plan!.canonicalRootNoteId).toBe("newRoot");
    expect(plan!.canonicalVersion).toBe("0.2.0");
    expect(plan!.obsoleteRootNoteIds).toEqual(["oldRoot"]);
    expect(plan!.obsoleteRuntimeNoteIds).toEqual(["oldRuntime"]);

    // User's customized values from 0.1.0 are preserved!
    expect(plan!.preservedConfigValues.maxResults).toBe("80");
    expect(plan!.preservedConfigValues.enableFuzzyMatch).toBe("false");
    expect(plan!.preservedConfigValues.language).toBe("en");
    // Unset keys keep defaults
    expect(plan!.preservedConfigValues.enableFullPinyin).toBe("true");

    // Merged history keeps newest timestamps and deduplicates noteB
    const restoredHistory = RecentHistoryStore.deserialize(plan!.mergedHistoryJson);
    expect(restoredHistory.getEntries()).toEqual([
      { noteId: "noteC", lastOpenedAt: 4000 },
      { noteId: "noteB", lastOpenedAt: 3000 },
      { noteId: "noteA", lastOpenedAt: 1000 }
    ]);

    // Primary launcher with user's custom shortcut is kept, duplicate is deleted
    expect(plan!.primaryLauncherToKeep?.noteId).toBe("launcher1");
    expect(plan!.primaryLauncherToKeep?.keyboardShortcut).toBe("alt+k");
    expect(plan!.duplicateLauncherNoteIdsToDelete).toEqual(["launcherDup"]);
    expect(plan!.needsCreateLauncher).toBe(false);
  });

  it("requests launcher creation on clean fresh install", () => {
    const plan = buildUpgradePlan(
      [
        {
          rootNoteId: "freshRoot",
          version: "0.1.0",
          utcDateCreated: "2026-12-08T00:00:00.000Z",
          configNoteId: "freshConfig",
          configValues: { maxResults: "50" },
          historyNoteId: "freshHist",
          historyJson: null,
          launcherActionNoteId: "freshAction",
          runtimeNoteId: "freshRuntime"
        }
      ],
      []
    );

    expect(plan).not.toBeNull();
    expect(plan!.needsCreateLauncher).toBe(true);
    expect(plan!.obsoleteRootNoteIds).toEqual([]);
  });
});

describe("Trilium ZIP manifest generation", () => {
  it("generates a valid TriliumNext 0.108.0 !!!meta.json structure and all note payloads", () => {
    const pkg = buildTriliumZipPackage(
      {
        runtimeJs: "// runtime",
        launcherActionJs: "// launcher",
        setupUpgradeJs: "// setup",
        rebuildIndexJs: "// rebuild",
        clearHistoryJs: "// clear"
      },
      "0.1.0"
    );

    expect(pkg.meta.formatVersion).toBe(1);
    expect(pkg.meta.appVersion).toBe(TARGET_TRILIUM_VERSION);
    expect(pkg.meta.files).toHaveLength(1);

    const root = pkg.meta.files[0]!;
    expect(root.children).toHaveLength(7);

    const zipPaths = new Set(pkg.files.map((f) => f.zipPath));
    expect(zipPaths.has("!!!meta.json")).toBe(true);
    expect(zipPaths.has(root.dataFileName)).toBe(true);

    const seenNoteIds = new Set<string>([root.noteId]);
    for (const child of root.children!) {
      expect(seenNoteIds.has(child.noteId)).toBe(false);
      seenNoteIds.add(child.noteId);
      expect(zipPaths.has(`${root.dirFileName}/${child.dataFileName}`)).toBe(true);
      expect(child.attributes.some((a) => a.name === "tqsPluginId" && a.value === PLUGIN_ID)).toBe(
        true
      );
    }

    const runtime = root.children!.find((c) =>
      c.attributes.some((a) => a.name === "tqsRole" && a.value === PLUGIN_ROLES.RUNTIME)
    );
    expect(runtime?.mime).toBe("application/javascript;env=frontend");
    expect(runtime?.attributes.some((a) => a.name === "widget")).toBe(true);

    const config = root.children!.find((c) =>
      c.attributes.some((a) => a.name === "tqsRole" && a.value === PLUGIN_ROLES.CONFIG)
    );
    expect(config).toBeDefined();
    for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
      expect(config!.attributes.some((a) => a.name === `label:${spec.key}`)).toBe(true);
      expect(config!.attributes.some((a) => a.name === spec.key && a.value === spec.defaultValue)).toBe(
        true
      );
    }
  });
});

describe("Serialized runOnBackend bridge isolation", () => {
  it("executes fetchBackendSnapshot callback via Function.toString() with zero outer closures and respects protected/archived/cloned notes", async () => {
    const makeBNote = (
      noteId: string,
      title: string,
      opts: Partial<TriliumBNote> & { children?: TriliumBNote[] } = {}
    ): TriliumBNote => {
      const children = opts.children ?? [];
      return {
        noteId,
        title,
        type: opts.type ?? "text",
        mime: opts.mime ?? "text/html",
        isProtected: opts.isProtected ?? false,
        isArchived: opts.isArchived ?? false,
        isDeleted: opts.isDeleted ?? false,
        getChildNotes: () => children,
        getContent: () => "",
        setContent: () => {},
        setLabel: () => {},
        setRelation: () => {},
        isContentAvailable: opts.isContentAvailable ?? (() => true),
        getOwnedLabelValue: () => null,
        getLabelValue: () => null
      };
    };

    const sharedClone = makeBNote("cloned1", "微信机器人开发");
    const lockedProtected = makeBNote("prot1", "[protected]", {
      isProtected: true,
      isContentAvailable: () => false
    });
    const unlockedProtected = makeBNote("prot2", "机密笔记", {
      isProtected: true,
      isContentAvailable: () => true
    });
    const archivedNote = makeBNote("arch1", "归档项目", { isArchived: true });
    const hiddenNote = makeBNote("_hidden", "Hidden System");

    const folderA = makeBNote("folderA", "项目", { children: [sharedClone, lockedProtected, unlockedProtected] });
    const folderB = makeBNote("folderB", "收藏", { children: [sharedClone, archivedNote] });
    const root = makeBNote("root", "root", { children: [folderA, folderB, hiddenNote] });

    const mockBackendApi = {
      getNote: (id: string) => (id === "root" ? root : null),
      getNotesWithLabel: () => []
    };

    const mockFrontendApi = {
      runOnBackend: async (fn: (...args: unknown[]) => unknown, params: unknown[] = []) => {
        // Simulate Trilium serializing `fn` across network boundary with zero lexical closure!
        const isolated = new Function("api", "params", `return (${fn.toString()})(...params);`);
        return isolated(mockBackendApi, params);
      }
    } as unknown as TriliumFrontendApi;

    const snapshot = await fetchBackendSnapshot(mockFrontendApi);
    const byId = new Map(snapshot.notes.map((n) => [n.noteId, n]));

    // Hidden and locked protected notes must NEVER appear
    expect(byId.has("_hidden")).toBe(false);
    expect(byId.has("prot1")).toBe(false);

    // Unlocked protected note in active protected session is indexed with isProtected=true
    expect(byId.get("prot2")?.isProtected).toBe(true);

    // Cloned note is deduplicated with cloneCount=2 and valid parent path
    expect(byId.get("cloned1")?.isCloned).toBe(true);
    expect(byId.get("cloned1")?.cloneCount).toBe(2);
    expect(byId.get("cloned1")?.pathDisplay).toBe("项目");

    // Archived note is marked archived
    expect(byId.get("arch1")?.isArchived).toBe(true);
  });

  it("supports pure-frontend snapshot traversal and launcher detection when backendScriptingEnabled=false", async () => {
    const makeFNote = (
      noteId: string,
      title: string,
      opts: Partial<TriliumFNote> & { childIds?: string[]; labels?: Record<string, string>; relations?: Record<string, string> } = {}
    ): TriliumFNote => {
      const childIds = opts.childIds ?? [];
      const labels = opts.labels ?? {};
      const relations = opts.relations ?? {};
      return {
        noteId,
        title,
        type: opts.type ?? "text",
        mime: opts.mime ?? "text/html",
        isProtected: opts.isProtected ?? false,
        isArchived: opts.isArchived ?? false,
        isDeleted: opts.isDeleted ?? false,
        getChildNoteIds: () => childIds,
        getChildNotes: async () => childIds.map((id) => notesById.get(id)!).filter(Boolean),
        getOwnedLabelValue: (k) => labels[k] ?? null,
        getLabelValue: (k) => labels[k] ?? null,
        getOwnedRelationValue: (k) => relations[k] ?? null,
        getRelationValue: (k) => relations[k] ?? null,
        isContentAvailable: opts.isContentAvailable ?? (() => true)
      };
    };

    const notesById = new Map<string, TriliumFNote>();
    notesById.set("root", makeFNote("root", "root", { childIds: ["f1", "_hidden"] }));
    notesById.set("f1", makeFNote("f1", "开发笔记", { childIds: ["n1", "protLocked"] }));
    notesById.set("n1", makeFNote("n1", "微信机器人开发"));
    notesById.set(
      "protLocked",
      makeFNote("protLocked", "[protected]", { isProtected: true, isContentAvailable: () => false })
    );
    notesById.set(
      "_lbVisibleLaunchers",
      makeFNote("_lbVisibleLaunchers", "Visible", { childIds: ["al_tqsQuickSearch"] })
    );
    notesById.set("al_tqsQuickSearch", makeFNote("al_tqsQuickSearch", "Quick Search", { type: "launcher" }));

    const mockFrontendApi = {
      isBackendScriptingEnabled: () => false,
      getNote: async (id: string) => notesById.get(id) ?? null,
      getNotes: async (ids: string[]) => ids.map((id) => notesById.get(id)!).filter(Boolean),
      searchForNotes: async () => []
    } as unknown as TriliumFrontendApi;

    const snap = await fetchFrontendSnapshot(mockFrontendApi);
    expect(snap.notes.map((n) => n.noteId).sort()).toEqual(["f1", "n1"]);
    expect(snap.notes.find((n) => n.noteId === "n1")?.pathDisplay).toBe("开发笔记");

    const launcherCheck = await detectExistingQuickSearchLauncher(mockFrontendApi);
    expect(launcherCheck.exists).toBe(true);
    expect(launcherCheck.launcherNoteId).toBe("al_tqsQuickSearch");
  });
});

