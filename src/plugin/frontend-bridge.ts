import {
  CONFIG_ATTR_KEYS,
  DEFAULT_ICON,
  DEFAULT_LAUNCHER_ID,
  DEFAULT_SHORTCUT,
  LABEL_PLUGIN_ID,
  LABEL_PLUGIN_ROLE,
  LABEL_PLUGIN_VERSION,
  LEGACY_LAUNCHER_IDS,
  PLUGIN_ID,
  PLUGIN_ROLES
} from "../core/constants.js";
import { compareSemver } from "../core/semver.js";
import type { NoteRecord } from "../core/types.js";
import type { BackendConfigPayload, BackendSnapshotPayload } from "./backend-bridge.js";
import type { TriliumBackendApi, TriliumBNote, TriliumFNote, TriliumFrontendApi } from "./trilium-api.js";

const ALL_CONFIG_KEYS = Object.values(CONFIG_ATTR_KEYS);

function resolveFNoteIcon(note: TriliumFNote): string {
  try {
    if (typeof note.getIcon === "function") {
      const icon = note.getIcon();
      if (icon && typeof icon === "string") {
        return icon;
      }
    }
  } catch {
    // ignore
  }
  const labelIcon = note.getLabelValue?.("iconClass");
  if (labelIcon) {
    return labelIcon;
  }
  switch (note.type) {
    case "code":
      return "bx bx-code-alt";
    case "book":
      return "bx bx-book";
    case "file":
      return "bx bx-file";
    case "image":
      return "bx bx-image";
    case "search":
      return "bx bx-search";
    case "relationMap":
      return "bx bx-network-chart";
    case "canvas":
      return "bx bx-shape-polygon";
    case "render":
      return "bx bx-layout";
    default:
      return "bx bx-note";
  }
}

function isFNoteProtectedReadable(note: TriliumFNote): boolean {
  if (!note.isProtected) {
    return true;
  }
  if (typeof note.isContentAvailable === "function" && !note.isContentAvailable()) {
    return false;
  }
  if (!note.title || note.title === "[protected]") {
    return false;
  }
  return true;
}

export function isBackendScriptingAvailable(frontendApi: TriliumFrontendApi): boolean {
  if (typeof frontendApi.isBackendScriptingEnabled === "function") {
    try {
      return Boolean(frontendApi.isBackendScriptingEnabled());
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Checks whether a Quick Search Script Launcher already exists in `_lbVisibleLaunchers`
 * or `_lbAvailableLaunchers` using pure Frontend API (works regardless of backendScriptingEnabled).
 */
export async function detectExistingQuickSearchLauncher(
  frontendApi: TriliumFrontendApi,
  knownActionNoteIds: Set<string> = new Set()
): Promise<{ exists: boolean; launcherNoteId: string | null; isVisible: boolean }> {
  if (typeof frontendApi.getNote !== "function") {
    return { exists: false, launcherNoteId: null, isVisible: false };
  }

  const knownIds = new Set<string>(LEGACY_LAUNCHER_IDS);

  for (const [containerId, isVisible] of [
    ["_lbVisibleLaunchers", true],
    ["_lbAvailableLaunchers", false]
  ] as const) {
    try {
      const container = await frontendApi.getNote(containerId);
      if (!container || container.isDeleted || typeof container.getChildNotes !== "function") {
        continue;
      }
      const children = await container.getChildNotes();
      for (const child of children) {
        if (!child || child.isDeleted) {
          continue;
        }
        const matchesId = knownIds.has(child.noteId);
        const matchesLabel =
          child.getOwnedLabelValue?.(LABEL_PLUGIN_ID) === PLUGIN_ID &&
          child.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.LAUNCHER;
        const scriptTarget = child.getOwnedRelationValue?.("script") ?? child.getRelationValue?.("script") ?? null;
        const matchesAction = Boolean(scriptTarget && knownActionNoteIds.has(scriptTarget));
        if (matchesId || matchesLabel || matchesAction) {
          return { exists: true, launcherNoteId: child.noteId, isVisible };
        }
      }
    } catch {
      // ignore
    }
  }

  return { exists: false, launcherNoteId: null, isVisible: false };
}

/**
 * Registers a native Trilium Script Launcher in the Launchbar.
 * - Uses `api.createOrUpdateLauncher` via backend when `backendScriptingEnabled` is true.
 * - Falls back to `api.addButtonToToolbar` (which calls `PUT /api/special-notes/api-script-launcher`,
 *   unaffected by `backendScriptingEnabled`) when backend scripting is disabled.
 */
export async function registerLaunchbarLauncher(
  frontendApi: TriliumFrontendApi,
  launcherActionNoteId: string | null
): Promise<boolean> {
  if (isBackendScriptingAvailable(frontendApi) && launcherActionNoteId) {
    try {
      await frontendApi.runOnBackend(
        (
          launcherId: string,
          actionNoteId: string,
          icon: string,
          shortcut: string,
          pluginId: string,
          labelPluginId: string,
          labelRole: string,
          roleLauncher: string
        ) => {
          const backendApi = (
            typeof api !== "undefined" ? api : (globalThis as unknown as { api: TriliumBackendApi }).api
          ) as TriliumBackendApi;
          if (typeof backendApi.createOrUpdateLauncher !== "function") {
            return false;
          }
          const res = backendApi.createOrUpdateLauncher({
            id: launcherId,
            type: "script",
            title: "Quick Search",
            isVisible: true,
            icon,
            keyboardShortcut: shortcut,
            scriptNoteId: actionNoteId
          }) as { note?: TriliumBNote } | undefined;
          const note = res?.note ?? backendApi.getNote(`al_${launcherId}`);
          if (note && !note.isDeleted) {
            note.setLabel(labelPluginId, pluginId);
            note.setLabel(labelRole, roleLauncher);
          }
          return true;
        },
        [
          DEFAULT_LAUNCHER_ID,
          launcherActionNoteId,
          DEFAULT_ICON,
          DEFAULT_SHORTCUT,
          PLUGIN_ID,
          LABEL_PLUGIN_ID,
          LABEL_PLUGIN_ROLE,
          PLUGIN_ROLES.LAUNCHER
        ]
      );
      return true;
    } catch {
      // fall through to frontend endpoint fallback
    }
  }

  if (typeof frontendApi.addButtonToToolbar === "function") {
    await frontendApi.addButtonToToolbar({
      id: DEFAULT_LAUNCHER_ID,
      title: "Quick Search",
      icon: DEFAULT_ICON.replace(/^bx-/, ""),
      shortcut: DEFAULT_SHORTCUT,
      action: () => {
        const ctrl = typeof window !== "undefined" ? window.__triliumQuickSearch : undefined;
        if (ctrl && typeof ctrl.toggle === "function") {
          ctrl.toggle();
        }
      }
    });
    return true;
  }

  return false;
}

/**
 * Pure-frontend batched BFS snapshot fetcher that works even when
 * TriliumNext 0.108.0's `backendScriptingEnabled` is `false` (default).
 */
export async function fetchFrontendSnapshot(
  frontendApi: TriliumFrontendApi,
  onFetchProgress?: (loaded: number) => void
): Promise<BackendSnapshotPayload & { launcherActionNoteIds: string[] }> {
  // 1. Find plugin root, config, history, and launcher action notes
  let pluginNotes: TriliumFNote[] = [];
  if (typeof frontendApi.searchForNotes === "function") {
    try {
      pluginNotes = (await frontendApi.searchForNotes(`#${LABEL_PLUGIN_ID}="${PLUGIN_ID}"`)).filter(
        (n) => n && !n.isDeleted
      );
    } catch {
      pluginNotes = [];
    }
  }

  const roots = pluginNotes
    .filter((n) => n.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.ROOT)
    .sort((a, b) => {
      const vc = compareSemver(
        b.getOwnedLabelValue?.(LABEL_PLUGIN_VERSION),
        a.getOwnedLabelValue?.(LABEL_PLUGIN_VERSION)
      );
      if (vc !== 0) {
        return vc;
      }
      return String(b.utcDateCreated || "").localeCompare(String(a.utcDateCreated || ""));
    });

  const canonicalRoot = roots[0] ?? null;

  const findRoleNote = async (role: string): Promise<TriliumFNote | null> => {
    if (canonicalRoot && typeof canonicalRoot.getChildNotes === "function") {
      try {
        const children = await canonicalRoot.getChildNotes();
        const direct = children.find(
          (c) => c && !c.isDeleted && c.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === role
        );
        if (direct) {
          return direct;
        }
      } catch {
        // ignore
      }
    }
    return pluginNotes.find((n) => n.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === role) ?? null;
  };

  const configNote = await findRoleNote(PLUGIN_ROLES.CONFIG);
  const historyNote = await findRoleNote(PLUGIN_ROLES.HISTORY);
  const launcherActionNoteIds = pluginNotes
    .filter((n) => n.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.LAUNCHER_ACTION)
    .map((n) => n.noteId);

  const configAttrs: Record<string, string | null> = {};
  if (configNote) {
    for (const key of ALL_CONFIG_KEYS) {
      configAttrs[key] = configNote.getOwnedLabelValue?.(key) ?? configNote.getLabelValue?.(key) ?? null;
    }
  }

  let historyJson: string | null = null;
  if (historyNote && typeof historyNote.getBlob === "function") {
    try {
      const blob = await historyNote.getBlob();
      if (blob && typeof blob.content === "string") {
        historyJson = blob.content;
      }
    } catch {
      historyJson = null;
    }
  }

  // 2. Batched level-by-level BFS from "root" via froca (`api.getNotes`)
  const notes: NoteRecord[] = [];
  if (typeof frontendApi.getNote !== "function") {
    return {
      notes,
      configAttrs,
      configNoteId: configNote?.noteId ?? null,
      historyJson,
      historyNoteId: historyNote?.noteId ?? null,
      pluginRootNoteId: canonicalRoot?.noteId ?? null,
      duplicateInstallCount: Math.max(1, roots.length),
      launcherActionNoteIds
    };
  }

  const rootNote = await frontendApi.getNote("root");
  if (!rootNote) {
    return {
      notes,
      configAttrs,
      configNoteId: configNote?.noteId ?? null,
      historyJson,
      historyNoteId: historyNote?.noteId ?? null,
      pluginRootNoteId: canonicalRoot?.noteId ?? null,
      duplicateInstallCount: Math.max(1, roots.length),
      launcherActionNoteIds
    };
  }

  interface QueueItem {
    noteId: string;
    ancestorIds: string[];
    ancestorTitles: string[];
    ancestorArchived: boolean;
  }

  interface PathCandidate {
    notePath: string;
    parentTitles: string[];
    archived: boolean;
  }

  const visited = new Map<string, { note: TriliumFNote; candidates: PathCandidate[] }>();
  const expanded = new Set<string>(["root"]);

  let frontier: QueueItem[] = (rootNote.getChildNoteIds?.() ?? [])
    .filter((id) => id && !id.startsWith("_"))
    .map((noteId) => ({
      noteId,
      ancestorIds: ["root"],
      ancestorTitles: [rootNote.title || "root"],
      ancestorArchived: false
    }));

  const BATCH_SIZE = 300;
  let loadedCount = 0;

  while (frontier.length > 0) {
    const uniqueIds = Array.from(new Set(frontier.map((item) => item.noteId)));
    const fetchedById = new Map<string, TriliumFNote>();

    for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
      const chunk = uniqueIds.slice(i, i + BATCH_SIZE);
      let loadedNotes: TriliumFNote[] = [];
      if (typeof frontendApi.getNotes === "function") {
        loadedNotes = await frontendApi.getNotes(chunk, true);
      } else {
        const results = await Promise.all(chunk.map((id) => frontendApi.getNote!(id)));
        loadedNotes = results.filter((n): n is TriliumFNote => Boolean(n));
      }
      for (const n of loadedNotes) {
        if (n && !n.isDeleted) {
          fetchedById.set(n.noteId, n);
        }
      }
      loadedCount += loadedNotes.length;
      onFetchProgress?.(loadedCount);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    const nextFrontier: QueueItem[] = [];
    for (const item of frontier) {
      const note = fetchedById.get(item.noteId);
      if (!note || note.isDeleted || note.noteId.startsWith("_")) {
        continue;
      }
      if (typeof note.isHiddenCompletely === "function" && note.isHiddenCompletely()) {
        continue;
      }
      if (item.ancestorIds.includes(note.noteId)) {
        continue;
      }
      if (!isFNoteProtectedReadable(note)) {
        continue;
      }

      const isArch = Boolean(item.ancestorArchived || note.isArchived || note.hasLabel?.("archived"));
      const nextIds = [...item.ancestorIds, note.noteId];
      const notePath = nextIds.join("/");
      const parentTitles = item.ancestorTitles.slice(1);

      let entry = visited.get(note.noteId);
      if (!entry) {
        entry = { note, candidates: [] };
        visited.set(note.noteId, entry);
      }
      entry.candidates.push({
        notePath,
        parentTitles,
        archived: isArch
      });

      if (!expanded.has(note.noteId)) {
        expanded.add(note.noteId);
        const childIds = (note.getChildNoteIds?.() ?? []).filter((id) => id && !id.startsWith("_"));
        const nextTitles = [...item.ancestorTitles, note.title || ""];
        for (const childId of childIds) {
          nextFrontier.push({
            noteId: childId,
            ancestorIds: nextIds,
            ancestorTitles: nextTitles,
            ancestorArchived: isArch
          });
        }
      }
    }

    frontier = nextFrontier;
  }

  for (const { note, candidates } of visited.values()) {
    const activeCandidate = candidates.find((c) => !c.archived);
    const best = activeCandidate ?? candidates[0]!;
    const allArchived = !activeCandidate;

    notes.push({
      noteId: note.noteId,
      title: note.title || "",
      notePath: best.notePath,
      parentPathTitles: best.parentTitles,
      pathDisplay: best.parentTitles.join(" / "),
      iconClass: resolveFNoteIcon(note),
      type: note.type || "text",
      mime: note.mime || "",
      isArchived: allArchived,
      isProtected: Boolean(note.isProtected),
      isCloned: candidates.length > 1,
      cloneCount: candidates.length,
      dateModified: note.utcDateModified || note.dateModified || ""
    });
  }

  return {
    notes,
    configAttrs,
    configNoteId: configNote?.noteId ?? null,
    historyJson,
    historyNoteId: historyNote?.noteId ?? null,
    pluginRootNoteId: canonicalRoot?.noteId ?? null,
    duplicateInstallCount: Math.max(1, roots.length),
    launcherActionNoteIds
  };
}

export async function fetchFrontendConfigOnly(
  frontendApi: TriliumFrontendApi,
  configNoteId: string | null
): Promise<BackendConfigPayload> {
  let note: TriliumFNote | null = null;
  if (configNoteId && typeof frontendApi.getNote === "function") {
    note = (await frontendApi.getNote(configNoteId)) ?? null;
  }
  if ((!note || note.isDeleted) && typeof frontendApi.searchForNotes === "function") {
    const found = await frontendApi.searchForNotes(`#${LABEL_PLUGIN_ID}="${PLUGIN_ID}"`);
    note =
      found.find((n) => !n.isDeleted && n.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.CONFIG) ??
      null;
  }

  const configAttrs: Record<string, string | null> = {};
  if (note) {
    for (const key of ALL_CONFIG_KEYS) {
      configAttrs[key] = note.getOwnedLabelValue?.(key) ?? note.getLabelValue?.(key) ?? null;
    }
  }
  return {
    configAttrs,
    configNoteId: note?.noteId ?? null
  };
}

export async function fetchFrontendNotesByIds(
  frontendApi: TriliumFrontendApi,
  noteIds: string[]
): Promise<{ updated: NoteRecord[]; removedIds: string[] }> {
  const updated: NoteRecord[] = [];
  const removedIds: string[] = [];
  if (noteIds.length === 0 || typeof frontendApi.getNote !== "function") {
    return { updated, removedIds };
  }

  for (const noteId of noteIds) {
    if (!noteId || noteId === "root" || noteId.startsWith("_")) {
      continue;
    }
    const note = await frontendApi.getNote(noteId);
    if (!note || note.isDeleted) {
      removedIds.push(noteId);
      continue;
    }
    if (typeof note.isHiddenCompletely === "function" && note.isHiddenCompletely()) {
      removedIds.push(noteId);
      continue;
    }
    if (!isFNoteProtectedReadable(note)) {
      removedIds.push(noteId);
      continue;
    }

    const bestPathIds =
      typeof note.getBestNotePath === "function" ? note.getBestNotePath("root") : [note.noteId];
    const parentTitles: string[] = [];
    let archivedOnPath = Boolean(note.isArchived || note.hasLabel?.("archived"));

    for (let i = 0; i < bestPathIds.length - 1; i++) {
      const pid = bestPathIds[i]!;
      if (pid === "root") {
        continue;
      }
      const pNote = await frontendApi.getNote(pid);
      if (pNote) {
        parentTitles.push(pNote.title || "");
        if (pNote.isArchived || pNote.hasLabel?.("archived")) {
          archivedOnPath = true;
        }
      }
    }

    const parentIds = (note.getParentNoteIds?.() ?? []).filter((id) => id && !id.startsWith("_"));

    updated.push({
      noteId: note.noteId,
      title: note.title || "",
      notePath: bestPathIds.join("/"),
      parentPathTitles: parentTitles,
      pathDisplay: parentTitles.join(" / "),
      iconClass: resolveFNoteIcon(note),
      type: note.type || "text",
      mime: note.mime || "",
      isArchived: archivedOnPath,
      isProtected: Boolean(note.isProtected),
      isCloned: parentIds.length > 1,
      cloneCount: Math.max(1, parentIds.length),
      dateModified: note.utcDateModified || note.dateModified || ""
    });
  }

  return { updated, removedIds };
}
