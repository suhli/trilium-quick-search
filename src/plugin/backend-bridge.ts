import {
  CONFIG_ATTR_KEYS,
  LABEL_PLUGIN_ID,
  LABEL_PLUGIN_ROLE,
  LABEL_PLUGIN_VERSION,
  PLUGIN_ID,
  PLUGIN_ROLES
} from "../core/constants.js";
import type { NoteRecord } from "../core/types.js";
import type { TriliumBackendApi, TriliumBNote, TriliumFrontendApi } from "./trilium-api.js";

export interface BackendSnapshotPayload {
  notes: NoteRecord[];
  configAttrs: Record<string, string | null>;
  configNoteId: string | null;
  historyJson: string | null;
  historyNoteId: string | null;
  pluginRootNoteId: string | null;
  launcherActionNoteIds: string[];
  duplicateInstallCount: number;
}

export interface BackendConfigPayload {
  configAttrs: Record<string, string | null>;
  configNoteId: string | null;
}

const ALL_CONFIG_KEYS = Object.values(CONFIG_ATTR_KEYS);

/**
 * Fetches full visible note metadata snapshot, plugin config attributes,
 * and persisted plugin history in a single official BackendScriptApi call.
 *
 * NOTE: The function passed to `api.runOnBackend` is serialized to Node.js and MUST NOT
 * capture any outer scope variables.
 */
export async function fetchBackendSnapshot(
  frontendApi: TriliumFrontendApi
): Promise<BackendSnapshotPayload> {
  return frontendApi.runOnBackend(
    (
      pluginId: string,
      labelPluginId: string,
      labelRole: string,
      labelVersion: string,
      roleRoot: string,
      roleConfig: string,
      roleHistory: string,
      roleLauncherAction: string,
      configKeys: string[]
    ): BackendSnapshotPayload => {
      const backendApi = (
        typeof api !== "undefined" ? api : (globalThis as unknown as { api: TriliumBackendApi }).api
      ) as TriliumBackendApi;

      const parseVer = (v: string | null | undefined): [number, number, number] => {
        const clean = String(v || "0.0.0")
          .trim()
          .replace(/^v/i, "")
          .split("-")[0];
        const parts = (clean || "0.0.0").split(".");
        return [
          Number.parseInt(parts[0] || "0", 10) || 0,
          Number.parseInt(parts[1] || "0", 10) || 0,
          Number.parseInt(parts[2] || "0", 10) || 0
        ];
      };

      const cmpVer = (a: string | null | undefined, b: string | null | undefined): number => {
        const pa = parseVer(a);
        const pb = parseVer(b);
        for (let i = 0; i < 3; i++) {
          if (pa[i]! !== pb[i]!) {
            return pa[i]! > pb[i]! ? 1 : -1;
          }
        }
        return 0;
      };

      const resolveIcon = (note: TriliumBNote): string => {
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
      };

      const isProtectedReadable = (note: TriliumBNote): boolean => {
        if (!note.isProtected) {
          return true;
        }
        if (typeof note.isContentAvailable === "function" && !note.isContentAvailable()) {
          return false;
        }
        const title = note.title;
        if (!title || title === "[protected]") {
          return false;
        }
        return true;
      };

      // 1. Locate canonical plugin root / config / history notes
      const pluginNotes = backendApi
        .getNotesWithLabel(labelPluginId, pluginId)
        .filter((n) => n && !n.isDeleted);

      const roots = pluginNotes
        .filter((n) => n.getOwnedLabelValue?.(labelRole) === roleRoot)
        .sort((a, b) => {
          const vc = cmpVer(
            b.getOwnedLabelValue?.(labelVersion),
            a.getOwnedLabelValue?.(labelVersion)
          );
          if (vc !== 0) {
            return vc;
          }
          return String(b.utcDateCreated || "").localeCompare(String(a.utcDateCreated || ""));
        });

      const canonicalRoot = roots[0] ?? null;

      const findRoleNote = (role: string): TriliumBNote | null => {
        if (canonicalRoot) {
          const direct = canonicalRoot
            .getChildNotes()
            .find((c) => !c.isDeleted && c.getOwnedLabelValue?.(labelRole) === role);
          if (direct) {
            return direct;
          }
        }
        return pluginNotes.find((n) => n.getOwnedLabelValue?.(labelRole) === role) ?? null;
      };

      const configNote = findRoleNote(roleConfig);
      const historyNote = findRoleNote(roleHistory);
      const launcherActionNoteIds = pluginNotes
        .filter((n) => n.getOwnedLabelValue?.(labelRole) === roleLauncherAction)
        .map((n) => n.noteId);

      const configAttrs: Record<string, string | null> = {};
      if (configNote) {
        for (const key of configKeys) {
          configAttrs[key] = configNote.getOwnedLabelValue?.(key) ?? configNote.getLabelValue?.(key) ?? null;
        }
      }

      let historyJson: string | null = null;
      if (historyNote) {
        try {
          const content = historyNote.getContent();
          historyJson = content === null || content === undefined ? null : String(content);
        } catch {
          historyJson = null;
        }
      }

      // 2. Traverse note tree from "root" using official Becca BNote methods
      const rootNote = backendApi.getNote("root");
      interface PathCandidate {
        notePath: string;
        parentTitles: string[];
        archived: boolean;
      }

      const visitedByNote = new Map<
        string,
        {
          note: TriliumBNote;
          candidates: PathCandidate[];
        }
      >();

      const walk = (
        current: TriliumBNote,
        ancestorIds: string[],
        ancestorTitles: string[],
        ancestorArchived: boolean
      ) => {
        const children = current.getChildNotes();
        for (const child of children) {
          if (!child || child.isDeleted) {
            continue;
          }
          if (child.noteId.startsWith("_")) {
            continue;
          }
          if (typeof child.isHiddenCompletely === "function" && child.isHiddenCompletely()) {
            continue;
          }
          // Cycle guard
          if (ancestorIds.includes(child.noteId)) {
            continue;
          }
          // Never bypass protected note restriction
          if (!isProtectedReadable(child)) {
            continue;
          }

          const isArch = Boolean(ancestorArchived || child.isArchived || child.hasLabel?.("archived"));
          const nextIds = [...ancestorIds, child.noteId];
          const notePath = nextIds.join("/");
          const parentTitles = ancestorTitles.slice(1); // omit "root"

          let entry = visitedByNote.get(child.noteId);
          if (!entry) {
            entry = { note: child, candidates: [] };
            visitedByNote.set(child.noteId, entry);
          }
          entry.candidates.push({
            notePath,
            parentTitles,
            archived: isArch
          });

          // Only descend once per noteId for non-cyclic traversal of children under its primary visit
          if (entry.candidates.length === 1) {
            walk(child, nextIds, [...ancestorTitles, child.title || ""], isArch);
          }
        }
      };

      if (rootNote) {
        walk(rootNote, [rootNote.noteId], [rootNote.title || "root"], false);
      }

      const notes: NoteRecord[] = [];
      for (const { note, candidates } of visitedByNote.values()) {
        // Prefer an unarchived path if the cloned note exists in both archived & active folders
        const activeCandidate = candidates.find((c) => !c.archived);
        const best = activeCandidate ?? candidates[0]!;
        const allArchived = !activeCandidate;

        notes.push({
          noteId: note.noteId,
          title: note.title || "",
          notePath: best.notePath,
          parentPathTitles: best.parentTitles,
          pathDisplay: best.parentTitles.join(" / "),
          iconClass: resolveIcon(note),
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
        configNoteId: configNote ? configNote.noteId : null,
        historyJson,
        historyNoteId: historyNote ? historyNote.noteId : null,
        pluginRootNoteId: canonicalRoot ? canonicalRoot.noteId : null,
        launcherActionNoteIds,
        duplicateInstallCount: roots.length
      };
    },
    [
      PLUGIN_ID,
      LABEL_PLUGIN_ID,
      LABEL_PLUGIN_ROLE,
      LABEL_PLUGIN_VERSION,
      PLUGIN_ROLES.ROOT,
      PLUGIN_ROLES.CONFIG,
      PLUGIN_ROLES.HISTORY,
      PLUGIN_ROLES.LAUNCHER_ACTION,
      ALL_CONFIG_KEYS
    ]
  );
}

export async function fetchBackendConfigOnly(
  frontendApi: TriliumFrontendApi,
  configNoteId: string | null
): Promise<BackendConfigPayload> {
  return frontendApi.runOnBackend(
    (
      targetConfigNoteId: string | null,
      pluginId: string,
      labelPluginId: string,
      labelRole: string,
      roleConfig: string,
      configKeys: string[]
    ): BackendConfigPayload => {
      const backendApi = (
        typeof api !== "undefined" ? api : (globalThis as unknown as { api: TriliumBackendApi }).api
      ) as TriliumBackendApi;
      let note = targetConfigNoteId ? backendApi.getNote(targetConfigNoteId) : null;
      if (!note || note.isDeleted) {
        const pluginNotes = backendApi
          .getNotesWithLabel(labelPluginId, pluginId)
          .filter((n) => !n.isDeleted);
        note = pluginNotes.find((n) => n.getOwnedLabelValue?.(labelRole) === roleConfig) ?? null;
      }

      const configAttrs: Record<string, string | null> = {};
      if (note) {
        for (const key of configKeys) {
          configAttrs[key] = note.getOwnedLabelValue?.(key) ?? note.getLabelValue?.(key) ?? null;
        }
      }
      return {
        configAttrs,
        configNoteId: note ? note.noteId : null
      };
    },
    [
      configNoteId,
      PLUGIN_ID,
      LABEL_PLUGIN_ID,
      LABEL_PLUGIN_ROLE,
      PLUGIN_ROLES.CONFIG,
      ALL_CONFIG_KEYS
    ]
  );
}

export async function fetchNotesByIds(
  frontendApi: TriliumFrontendApi,
  noteIds: string[]
): Promise<{ updated: NoteRecord[]; removedIds: string[] }> {
  if (noteIds.length === 0) {
    return { updated: [], removedIds: [] };
  }

  return frontendApi.runOnBackend(
    (ids: string[]): { updated: NoteRecord[]; removedIds: string[] } => {
      const backendApi = (
        typeof api !== "undefined" ? api : (globalThis as unknown as { api: TriliumBackendApi }).api
      ) as TriliumBackendApi;
      const updated: NoteRecord[] = [];
      const removedIds: string[] = [];

      const resolveIcon = (note: TriliumBNote): string => {
        try {
          if (typeof note.getIcon === "function") {
            const icon = note.getIcon();
            if (icon) {
              return icon;
            }
          }
        } catch {
          // ignore
        }
        return note.getLabelValue?.("iconClass") || "bx bx-note";
      };

      for (const noteId of ids) {
        if (!noteId || noteId === "root" || noteId.startsWith("_")) {
          continue;
        }
        const note = backendApi.getNote(noteId);
        if (!note || note.isDeleted) {
          removedIds.push(noteId);
          continue;
        }
        if (typeof note.isHiddenCompletely === "function" && note.isHiddenCompletely()) {
          removedIds.push(noteId);
          continue;
        }
        if (note.isProtected) {
          const readable =
            (typeof note.isContentAvailable !== "function" || note.isContentAvailable()) &&
            Boolean(note.title) &&
            note.title !== "[protected]";
          if (!readable) {
            removedIds.push(noteId);
            continue;
          }
        }

        const bestPathIds =
          typeof note.getBestNotePath === "function" ? note.getBestNotePath() : [note.noteId];
        const parentTitles: string[] = [];
        let archivedOnPath = Boolean(note.isArchived || note.hasLabel?.("archived"));

        for (let i = 0; i < bestPathIds.length - 1; i++) {
          const pid = bestPathIds[i]!;
          if (pid === "root") {
            continue;
          }
          const pNote = backendApi.getNote(pid);
          if (pNote) {
            parentTitles.push(pNote.title || "");
            if (pNote.isArchived || pNote.hasLabel?.("archived")) {
              archivedOnPath = true;
            }
          }
        }

        const parents = typeof note.getParentNotes === "function" ? note.getParentNotes() : [];
        const visibleParents = parents.filter((p) => p && !p.isDeleted && !p.noteId.startsWith("_"));

        updated.push({
          noteId: note.noteId,
          title: note.title || "",
          notePath: bestPathIds.join("/"),
          parentPathTitles: parentTitles,
          pathDisplay: parentTitles.join(" / "),
          iconClass: resolveIcon(note),
          type: note.type || "text",
          mime: note.mime || "",
          isArchived: archivedOnPath,
          isProtected: Boolean(note.isProtected),
          isCloned: visibleParents.length > 1,
          cloneCount: Math.max(1, visibleParents.length),
          dateModified: note.utcDateModified || note.dateModified || ""
        });
      }

      return { updated, removedIds };
    },
    [noteIds]
  );
}

export async function saveHistoryToBackend(
  frontendApi: TriliumFrontendApi,
  historyNoteId: string | null,
  pluginRootNoteId: string | null,
  serializedJson: string
): Promise<string | null> {
  return frontendApi.runOnBackend(
    (
      targetHistoryId: string | null,
      rootId: string | null,
      content: string,
      pluginId: string,
      labelPluginId: string,
      labelRole: string,
      roleHistory: string
    ): string | null => {
      const backendApi = (
        typeof api !== "undefined" ? api : (globalThis as unknown as { api: TriliumBackendApi }).api
      ) as TriliumBackendApi;
      let note = targetHistoryId ? backendApi.getNote(targetHistoryId) : null;

      if (!note || note.isDeleted) {
        const pluginNotes = backendApi
          .getNotesWithLabel(labelPluginId, pluginId)
          .filter((n) => !n.isDeleted);
        note = pluginNotes.find((n) => n.getOwnedLabelValue?.(labelRole) === roleHistory) ?? null;
      }

      if (!note && rootId) {
        const root = backendApi.getNote(rootId);
        if (root && !root.isDeleted) {
          if (typeof backendApi.createNewNote === "function") {
            const created = backendApi.createNewNote({
              parentNoteId: root.noteId,
              title: "Quick Search History",
              content,
              type: "code",
              mime: "application/json"
            });
            note = created.note;
          } else if (typeof backendApi.createDataNote === "function") {
            const created = backendApi.createDataNote(
              root.noteId,
              "Quick Search History",
              JSON.parse(content)
            );
            note = created.note;
          }
          if (note) {
            note.setLabel(labelPluginId, pluginId);
            note.setLabel(labelRole, roleHistory);
            note.setLabel("readOnly");
            return note.noteId;
          }
        }
      }

      if (note && !note.isDeleted) {
        note.setContent(content);
        return note.noteId;
      }

      return null;
    },
    [
      historyNoteId,
      pluginRootNoteId,
      serializedJson,
      PLUGIN_ID,
      LABEL_PLUGIN_ID,
      LABEL_PLUGIN_ROLE,
      PLUGIN_ROLES.HISTORY
    ]
  );
}
