export interface TriliumAttribute {
  attributeId?: string;
  noteId?: string;
  type: "label" | "relation";
  name: string;
  value: string;
  isInheritable?: boolean;
  position?: number;
}

export interface TriliumFNote {
  noteId: string;
  title: string;
  type: string;
  mime: string;
  isProtected?: boolean;
  isArchived?: boolean;
  isDeleted?: boolean;
  dateModified?: string;
  utcDateModified?: string;
  dateCreated?: string;
  utcDateCreated?: string;
  getIcon?: () => string;
  getLabelValue?: (name: string) => string | null;
  getOwnedLabelValue?: (name: string) => string | null;
  getOwnedRelationValue?: (name: string) => string | null;
  getRelationValue?: (name: string) => string | null;
  hasLabel?: (name: string) => boolean;
  getChildNoteIds?: () => string[];
  getChildNotes?: () => Promise<TriliumFNote[]>;
  getParentNoteIds?: () => string[];
  getBestNotePath?: (hoistedNoteId?: string) => string[];
  getBestNotePathString?: (hoistedNoteId?: string) => string;
  isHiddenCompletely?: () => boolean;
  isContentAvailable?: () => boolean;
  getBlob?: () => Promise<{ content?: string | null } | null>;
}

export interface TriliumNoteContext {
  noteId?: string | null;
  notePath?: string | null;
  note?: TriliumFNote | null;
}

export interface TriliumLoadResults {
  getNoteRows?: () => Array<{ noteId?: string; isDeleted?: boolean | number }>;
  getBranchRows?: () => Array<{ noteId?: string; parentNoteId?: string; isDeleted?: boolean | number }>;
  getAttributeRows?: () => Array<{ noteId?: string; name?: string; type?: string }>;
  isNoteReloaded?: (noteId: string) => boolean;
  isNoteContentReloaded?: (noteId: string) => boolean;
  isEmpty?: () => boolean;
}

export interface TriliumBasicWidgetInstance {
  $widget?: {
    0?: HTMLElement;
    length?: number;
    hide?: () => unknown;
    empty?: () => unknown;
    remove?: () => unknown;
  };
  noteId?: string | null;
  notePath?: string | null;
  note?: TriliumFNote | null;
  noteContext?: TriliumNoteContext | null;
  contentSized?(): void;
  isEnabled?(): boolean;
  doRender?(): unknown;
  refreshWithNote?(note: TriliumFNote): void | Promise<void>;
  noteSwitchedAndActivatedEvent?(payload: {
    noteContext?: TriliumNoteContext | null;
    notePath?: string | null;
  }): void | Promise<void>;
  activeContextChangedEvent?(payload: {
    noteContext?: TriliumNoteContext | null;
  }): void | Promise<void>;
  entitiesReloadedEvent?(payload: {
    loadResults?: TriliumLoadResults | null;
  }): void | Promise<void>;
}

export interface TriliumWidgetConstructor {
  new (): TriliumBasicWidgetInstance;
}

export interface TriliumFrontendApi {
  startNote?: TriliumFNote;
  currentNote?: TriliumFNote;
  BasicWidget: TriliumWidgetConstructor;
  NoteContextAwareWidget: TriliumWidgetConstructor;
  activateNote: (notePath: string) => Promise<void>;
  openTabWithNote: (notePath: string, activate: boolean) => Promise<void>;
  getActiveContextNote: () => TriliumFNote | null | undefined;
  getActiveContextNotePath?: () => string | null | undefined;
  getNote?: (noteId: string) => Promise<TriliumFNote | null> | TriliumFNote | null;
  getNotes?: (noteIds: string[], silentNotFoundError?: boolean) => Promise<TriliumFNote[]>;
  searchForNotes?: (searchString: string) => Promise<TriliumFNote[]>;
  isBackendScriptingEnabled?: () => boolean;
  bindGlobalShortcut?: (
    keyboardShortcut: string,
    handler: ((e: KeyboardEvent) => void) | null,
    namespace?: string | null
  ) => unknown;
  addButtonToToolbar?: (opts: {
    id: string;
    title: string;
    icon: string;
    shortcut: string;
    action: () => void;
  }) => Promise<void> | void;
  getRecentNotes?: () => Promise<Array<{ noteId: string; utcDateCreated?: string; lastOpenedAt?: number }>>;
  runOnBackend: <TResult, TParams extends unknown[] = unknown[]>(
    fn: (...args: TParams) => TResult,
    params?: TParams
  ) => Promise<TResult>;
  showMessage: (message: string) => void;
  showError?: (message: string) => void;
  waitUntilSynced?: () => Promise<void>;
}

export interface TriliumBNote {
  noteId: string;
  title: string;
  type: string;
  mime: string;
  isProtected: boolean;
  isArchived?: boolean;
  isDeleted: boolean;
  dateCreated?: string;
  utcDateCreated?: string;
  dateModified?: string;
  utcDateModified?: string;
  getChildNotes: () => TriliumBNote[];
  getParentNotes?: () => TriliumBNote[];
  getBestNotePath?: (hoistedNoteId?: string) => string[];
  getIcon?: () => string;
  getContent: () => string | Buffer | null;
  setContent: (content: string) => void;
  getAttributes?: () => TriliumAttribute[];
  getOwnedAttributes?: () => TriliumAttribute[];
  getLabelValue?: (name: string) => string | null;
  getOwnedLabelValue?: (name: string) => string | null;
  getOwnedRelationValue?: (name: string) => string | null;
  setLabel: (name: string, value?: string) => void;
  removeLabel?: (name: string, value?: string) => void;
  setRelation: (name: string, targetNoteId: string) => void;
  removeRelation?: (name: string, targetNoteId?: string) => void;
  deleteNote?: () => void;
  isHiddenCompletely?: () => boolean;
  isContentAvailable?: () => boolean;
  hasLabel?: (name: string, value?: string) => boolean;
}

export interface TriliumCreateNoteResult {
  note: TriliumBNote;
}

export interface TriliumBackendApi {
  getNote: (noteId: string) => TriliumBNote | null;
  getNoteWithLabel: (name: string, value?: string) => TriliumBNote | null;
  getNotesWithLabel: (name: string, value?: string) => TriliumBNote[];
  createTextNote: (parentNoteId: string, title: string, content?: string) => TriliumCreateNoteResult;
  createDataNote?: (
    parentNoteId: string,
    title: string,
    content?: unknown
  ) => TriliumCreateNoteResult;
  createNewNote?: (params: {
    parentNoteId: string;
    title: string;
    content: string;
    type: string;
    mime?: string;
  }) => TriliumCreateNoteResult;
  createOrUpdateLauncher?: (opts: {
    id: string;
    type: "script" | "note" | "customWidget";
    title: string;
    isVisible: boolean;
    icon?: string;
    keyboardShortcut?: string;
    scriptNoteId?: string;
    targetNoteId?: string;
  }) => { note?: TriliumBNote } | unknown;
  log: (message: string) => void;
}

export interface QuickSearchPublicController {
  version: string;
  instanceId: string;
  open: () => void;
  close: () => void;
  toggle: () => void;
  rebuildIndex: () => Promise<void>;
  clearHistory: () => Promise<void>;
  reloadConfig: () => Promise<void>;
  getStatus: () => {
    version: string;
    indexedCount: number;
    isReady: boolean;
    isBuilding: boolean;
    recentCount: number;
    duplicateInstallCount: number;
    workerMode: "web-worker" | "inline-fallback" | "uninitialized";
  };
  dispose: () => void;
}

declare global {
  // Trilium injects `api` and `$` as execution-scope variables in frontend/backend scripts.
  const api: unknown;
  const $: ((el: HTMLElement) => unknown) | undefined;

  interface Window {
    __triliumQuickSearch?: QuickSearchPublicController;
  }
}
