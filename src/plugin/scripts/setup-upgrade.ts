import { CONFIG_PROMOTED_ATTRIBUTES } from "../../core/config.js";
import {
  DEFAULT_ICON,
  DEFAULT_LAUNCHER_ID,
  DEFAULT_SHORTCUT,
  LABEL_PLUGIN_ID,
  LABEL_PLUGIN_ROLE,
  LABEL_PLUGIN_VERSION,
  LEGACY_LAUNCHER_IDS,
  PLUGIN_ID,
  PLUGIN_ROLES,
  PLUGIN_VERSION
} from "../../core/constants.js";
import {
  buildUpgradePlan,
  type LauncherSnapshot,
  type PluginInstallSnapshot
} from "../../core/upgrade-planner.js";
import type { TriliumBackendApi, TriliumBNote } from "../trilium-api.js";

const backendApi = (
  typeof api !== "undefined" ? api : (globalThis as unknown as { api?: TriliumBackendApi }).api
) as TriliumBackendApi | undefined;

function findChildByRole(root: TriliumBNote, role: string): TriliumBNote | null {
  for (const child of root.getChildNotes()) {
    if (!child || child.isDeleted) {
      continue;
    }
    if (child.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === role) {
      return child;
    }
  }
  return null;
}

function collectLaunchers(
  api: TriliumBackendApi,
  knownActionNoteIds: Set<string>
): LauncherSnapshot[] {
  const found = new Map<string, LauncherSnapshot>();

  const inspectContainer = (containerId: string, isVisible: boolean) => {
    const container = api.getNote(containerId);
    if (!container || container.isDeleted) {
      return;
    }
    for (const child of container.getChildNotes()) {
      if (!child || child.isDeleted) {
        continue;
      }
      const hasPluginLabel =
        child.getOwnedLabelValue?.(LABEL_PLUGIN_ID) === PLUGIN_ID &&
        child.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.LAUNCHER;
      const scriptTarget = child.getOwnedRelationValue?.("script") ?? null;
      const matchesAction = Boolean(scriptTarget && knownActionNoteIds.has(scriptTarget));
      const matchesId = (LEGACY_LAUNCHER_IDS as readonly string[]).includes(child.noteId);

      if (hasPluginLabel || matchesAction || matchesId) {
        found.set(child.noteId, {
          noteId: child.noteId,
          title: child.title || "Quick Search",
          keyboardShortcut: child.getOwnedLabelValue?.("keyboardShortcut") ?? null,
          iconClass: child.getOwnedLabelValue?.("iconClass") ?? null,
          isVisible,
          scriptNoteId: scriptTarget
        });
      }
    }
  };

  inspectContainer("_lbVisibleLaunchers", true);
  inspectContainer("_lbAvailableLaunchers", false);

  return Array.from(found.values());
}

function runSetupAndUpgrade(api: TriliumBackendApi): Record<string, unknown> {
  const allPluginNotes = api
    .getNotesWithLabel(LABEL_PLUGIN_ID, PLUGIN_ID)
    .filter((n) => n && !n.isDeleted);

  const rootNotes = allPluginNotes.filter(
    (n) => n.getOwnedLabelValue?.(LABEL_PLUGIN_ROLE) === PLUGIN_ROLES.ROOT
  );

  if (rootNotes.length === 0) {
    api.log(`[${PLUGIN_ID}] No plugin root note found. Please import the plugin ZIP first.`);
    return { ok: false, reason: "no_plugin_root" };
  }

  const knownActionNoteIds = new Set<string>();
  const installs: PluginInstallSnapshot[] = rootNotes.map((root) => {
    const configNote = findChildByRole(root, PLUGIN_ROLES.CONFIG);
    const historyNote = findChildByRole(root, PLUGIN_ROLES.HISTORY);
    const launcherActionNote = findChildByRole(root, PLUGIN_ROLES.LAUNCHER_ACTION);
    const runtimeNote = findChildByRole(root, PLUGIN_ROLES.RUNTIME);

    if (launcherActionNote) {
      knownActionNoteIds.add(launcherActionNote.noteId);
    }

    const configValues: Record<string, string | null> = {};
    if (configNote) {
      for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
        configValues[spec.key] = configNote.getOwnedLabelValue?.(spec.key) ?? null;
      }
    }

    let historyJson: string | null = null;
    if (historyNote) {
      try {
        const raw = historyNote.getContent();
        historyJson = raw === null || raw === undefined ? null : String(raw);
      } catch {
        historyJson = null;
      }
    }

    return {
      rootNoteId: root.noteId,
      version: root.getOwnedLabelValue?.(LABEL_PLUGIN_VERSION) || PLUGIN_VERSION,
      utcDateCreated: root.utcDateCreated || root.dateCreated || "",
      configNoteId: configNote ? configNote.noteId : null,
      configValues,
      historyNoteId: historyNote ? historyNote.noteId : null,
      historyJson,
      launcherActionNoteId: launcherActionNote ? launcherActionNote.noteId : null,
      runtimeNoteId: runtimeNote ? runtimeNote.noteId : null
    };
  });

  const existingLaunchers = collectLaunchers(api, knownActionNoteIds);
  const plan = buildUpgradePlan(installs, existingLaunchers);
  if (!plan) {
    return { ok: false, reason: "empty_plan" };
  }

  // 1. Apply preserved config values and ensure all promoted attribute definitions exist
  if (plan.canonicalConfigNoteId) {
    const configNote = api.getNote(plan.canonicalConfigNoteId);
    if (configNote && !configNote.isDeleted) {
      for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
        configNote.setLabel(`label:${spec.key}`, spec.definition);
        configNote.setLabel(spec.key, plan.preservedConfigValues[spec.key] ?? spec.defaultValue);
      }
    }
  }

  // 2. Write merged recent history to canonical history note
  if (plan.canonicalHistoryNoteId) {
    const historyNote = api.getNote(plan.canonicalHistoryNoteId);
    if (historyNote && !historyNote.isDeleted) {
      historyNote.setContent(plan.mergedHistoryJson);
    }
  }

  // 3. Preserve or create native Script Launcher without overwriting user shortcut/icon/visibility
  let launcherStatus = "manual_required";
  if (plan.canonicalLauncherActionNoteId) {
    if (plan.primaryLauncherToKeep) {
      const launcherNote = api.getNote(plan.primaryLauncherToKeep.noteId);
      if (launcherNote && !launcherNote.isDeleted) {
        launcherNote.setRelation("script", plan.canonicalLauncherActionNoteId);
        launcherNote.setLabel(LABEL_PLUGIN_ID, PLUGIN_ID);
        launcherNote.setLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.LAUNCHER);
        launcherStatus = "updated_existing";
      }
    } else if (plan.needsCreateLauncher && typeof api.createOrUpdateLauncher === "function") {
      const createdRes = api.createOrUpdateLauncher({
        id: DEFAULT_LAUNCHER_ID,
        type: "script",
        title: "Quick Search",
        isVisible: true,
        icon: DEFAULT_ICON,
        keyboardShortcut: DEFAULT_SHORTCUT,
        scriptNoteId: plan.canonicalLauncherActionNoteId
      }) as { note?: TriliumBNote } | undefined;
      const created = createdRes?.note ?? api.getNote(`al_${DEFAULT_LAUNCHER_ID}`);
      if (created && !created.isDeleted) {
        created.setLabel(LABEL_PLUGIN_ID, PLUGIN_ID);
        created.setLabel(LABEL_PLUGIN_ROLE, PLUGIN_ROLES.LAUNCHER);
      }
      launcherStatus = "created";
    }
  }

  // 4. Clean up duplicate launchers
  for (const dupLauncherId of plan.duplicateLauncherNoteIdsToDelete) {
    const dup = api.getNote(dupLauncherId);
    if (dup && !dup.isDeleted && typeof dup.deleteNote === "function") {
      dup.deleteNote();
    }
  }

  // 5. Disable old duplicate widgets and remove superseded plugin subtrees
  for (const oldRuntimeId of plan.obsoleteRuntimeNoteIds) {
    const rt = api.getNote(oldRuntimeId);
    if (rt && !rt.isDeleted) {
      rt.removeLabel?.("widget");
      rt.removeLabel?.("run");
    }
  }
  for (const oldRootId of plan.obsoleteRootNoteIds) {
    const oldRoot = api.getNote(oldRootId);
    if (oldRoot && !oldRoot.isDeleted && typeof oldRoot.deleteNote === "function") {
      oldRoot.deleteNote();
    }
  }

  const summary = {
    ok: true,
    version: plan.canonicalVersion,
    canonicalRootNoteId: plan.canonicalRootNoteId,
    removedOldInstallCount: plan.obsoleteRootNoteIds.length,
    removedDuplicateLauncherCount: plan.duplicateLauncherNoteIdsToDelete.length,
    launcherStatus
  };

  api.log(`[${PLUGIN_ID}] Setup/Upgrade complete: ${JSON.stringify(summary)}`);
  return summary;
}

if (backendApi) {
  const result = runSetupAndUpgrade(backendApi);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = result;
  }
}
