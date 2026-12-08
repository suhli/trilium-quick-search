import { CONFIG_PROMOTED_ATTRIBUTES } from "./config.js";
import { RecentHistoryStore } from "./history.js";
import { compareSemver } from "./semver.js";

export interface PluginInstallSnapshot {
  rootNoteId: string;
  version: string;
  utcDateCreated: string;
  configNoteId: string | null;
  configValues: Record<string, string | null>;
  historyNoteId: string | null;
  historyJson: string | null;
  launcherActionNoteId: string | null;
  runtimeNoteId: string | null;
}

export interface LauncherSnapshot {
  noteId: string;
  title: string;
  keyboardShortcut: string | null;
  iconClass: string | null;
  isVisible: boolean;
  scriptNoteId: string | null;
}

export interface UpgradePlan {
  canonicalRootNoteId: string;
  canonicalVersion: string;
  canonicalConfigNoteId: string | null;
  canonicalHistoryNoteId: string | null;
  canonicalLauncherActionNoteId: string | null;
  obsoleteRootNoteIds: string[];
  obsoleteRuntimeNoteIds: string[];
  preservedConfigValues: Record<string, string>;
  mergedHistoryJson: string;
  primaryLauncherToKeep: LauncherSnapshot | null;
  duplicateLauncherNoteIdsToDelete: string[];
  needsCreateLauncher: boolean;
}

/**
 * Computes a deterministic, idempotent install/upgrade plan across one or more
 * imported copies of `trilium-quick-search`.
 *
 * Guarantees:
 * - Newest semver installation becomes canonical.
 * - Existing user config values from the previous installation are preserved,
 *   while newly added config keys retain their defaults.
 * - Independent recent history entries across installations are merged and deduplicated.
 * - Existing Script Launcher (including user's custom shortcut, icon, and visibility)
 *   is preserved and re-pointed to the canonical launcher action note.
 * - Duplicate/old plugin roots, duplicate runtime widgets, and duplicate launchers are removed.
 */
export function buildUpgradePlan(
  installs: PluginInstallSnapshot[],
  existingLaunchers: LauncherSnapshot[],
  maxRecentNotes: number = 30
): UpgradePlan | null {
  if (installs.length === 0) {
    return null;
  }

  const sorted = [...installs].sort((a, b) => {
    const vc = compareSemver(b.version, a.version);
    if (vc !== 0) {
      return vc;
    }
    return b.utcDateCreated.localeCompare(a.utcDateCreated);
  });

  const canonical = sorted[0]!;
  const obsolete = sorted.slice(1);

  // Start with defaults for all known config keys
  const preservedConfigValues: Record<string, string> = {};
  for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
    preservedConfigValues[spec.key] = spec.defaultValue;
  }

  // Apply oldest -> newest obsolete user values first (so previous installation's
  // customized values override defaults), then apply canonical ONLY when there is no
  // previous installation (fresh install or single install re-run).
  if (obsolete.length > 0) {
    const oldestFirst = [...obsolete].reverse();
    for (const prev of oldestFirst) {
      for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
        const val = prev.configValues[spec.key];
        if (val !== null && val !== undefined && String(val).trim() !== "") {
          preservedConfigValues[spec.key] = String(val);
        }
      }
    }
  } else {
    for (const spec of CONFIG_PROMOTED_ATTRIBUTES) {
      const val = canonical.configValues[spec.key];
      if (val !== null && val !== undefined && String(val).trim() !== "") {
        preservedConfigValues[spec.key] = String(val);
      }
    }
  }

  // Merge recent history across all installations (newest timestamps win, deduplicated)
  const mergedHistory = new RecentHistoryStore([]);
  const configuredMaxRecent = Number.parseInt(
    preservedConfigValues.maxRecentNotes || String(maxRecentNotes),
    10
  );
  const effectiveMaxRecent =
    Number.isFinite(configuredMaxRecent) && configuredMaxRecent > 0
      ? configuredMaxRecent
      : maxRecentNotes;

  for (const inst of sorted) {
    if (inst.historyJson) {
      const parsed = RecentHistoryStore.deserialize(inst.historyJson, effectiveMaxRecent);
      mergedHistory.merge(parsed.getEntries(), effectiveMaxRecent);
    }
  }

  // Select primary launcher to preserve (prefer visible launcher with a shortcut)
  const sortedLaunchers = [...existingLaunchers].sort((a, b) => {
    if (a.isVisible !== b.isVisible) {
      return a.isVisible ? -1 : 1;
    }
    const aHasShortcut = Boolean(a.keyboardShortcut?.trim());
    const bHasShortcut = Boolean(b.keyboardShortcut?.trim());
    if (aHasShortcut !== bHasShortcut) {
      return aHasShortcut ? -1 : 1;
    }
    return a.noteId.localeCompare(b.noteId);
  });

  const primaryLauncher = sortedLaunchers[0] ?? null;
  const duplicateLaunchers = sortedLaunchers.slice(1).map((l) => l.noteId);

  return {
    canonicalRootNoteId: canonical.rootNoteId,
    canonicalVersion: canonical.version,
    canonicalConfigNoteId: canonical.configNoteId,
    canonicalHistoryNoteId: canonical.historyNoteId,
    canonicalLauncherActionNoteId: canonical.launcherActionNoteId,
    obsoleteRootNoteIds: obsolete.map((o) => o.rootNoteId),
    obsoleteRuntimeNoteIds: obsolete
      .map((o) => o.runtimeNoteId)
      .filter((id): id is string => Boolean(id)),
    preservedConfigValues,
    mergedHistoryJson: mergedHistory.serialize(),
    primaryLauncherToKeep: primaryLauncher,
    duplicateLauncherNoteIdsToDelete: duplicateLaunchers,
    needsCreateLauncher: primaryLauncher === null
  };
}
