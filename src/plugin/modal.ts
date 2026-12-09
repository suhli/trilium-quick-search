import type { MatchRange, QuickSearchConfig, SearchResultItem } from "../core/types.js";
import { getUiStrings, isMacPlatform, resolveLocale, type UiStrings } from "./i18n.js";
import { ensureQuickSearchStyles } from "./styles.js";

export type OpenTargetMode = "current" | "new-tab" | "background-tab";

export interface ModalCallbacks {
  getConfig: () => QuickSearchConfig;
  getState: () => {
    isReady: boolean;
    isBuilding: boolean;
    progressProcessed: number;
    progressTotal: number;
    indexedCount: number;
    errorMessage: string | null;
    duplicateInstallCount: number;
    hasNativeLauncher: boolean;
  };
  queryItems: (query: string) => Promise<SearchResultItem[]>;
  onOpenNote: (item: SearchResultItem, mode: OpenTargetMode) => Promise<void>;
  onRebuildIndex: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onAddToLaunchbar: () => Promise<void>;
  onRetryInit: () => Promise<void>;
  onClosed?: () => void;
}

function appendHighlightedText(
  container: HTMLElement,
  text: string,
  ranges: MatchRange[]
): void {
  if (ranges.length === 0) {
    container.appendChild(document.createTextNode(text));
    return;
  }

  let cursor = 0;
  for (const range of ranges) {
    const start = Math.max(cursor, Math.min(text.length, range.start));
    const end = Math.max(start, Math.min(text.length, range.end));
    if (start > cursor) {
      container.appendChild(document.createTextNode(text.slice(cursor, start)));
    }
    if (end > start) {
      const mark = document.createElement("mark");
      mark.className = "tqs-mark";
      mark.textContent = text.slice(start, end);
      container.appendChild(mark);
    }
    cursor = end;
  }
  if (cursor < text.length) {
    container.appendChild(document.createTextNode(text.slice(cursor)));
  }
}

export class QuickSearchModal {
  private readonly callbacks: ModalCallbacks;
  private readonly isMac: boolean;

  private backdropEl: HTMLDivElement | null = null;
  private inputEl: HTMLInputElement | null = null;
  private clearBtnEl: HTMLButtonElement | null = null;
  private bannerAreaEl: HTMLDivElement | null = null;
  private sectionLabelEl: HTMLDivElement | null = null;
  private listEl: HTMLUListElement | null = null;
  private footerEl: HTMLDivElement | null = null;

  private items: SearchResultItem[] = [];
  private selectedIndex = 0;
  private renderSeq = 0;
  private isOpenFlag = false;
  private isComposing = false;
  private lastCompositionEndAt = 0;
  private previousFocusedEl: HTMLElement | null = null;
  private cleanupFns: Array<() => void> = [];

  constructor(callbacks: ModalCallbacks) {
    this.callbacks = callbacks;
    this.isMac = isMacPlatform();
  }

  get isOpen(): boolean {
    return this.isOpenFlag;
  }

  private getStrings(): UiStrings {
    const config = this.callbacks.getConfig();
    return getUiStrings(resolveLocale(config.language), this.isMac);
  }

  open(): void {
    if (this.isOpenFlag) {
      this.inputEl?.focus();
      this.inputEl?.select();
      return;
    }

    ensureQuickSearchStyles();
    this.previousFocusedEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.isOpenFlag = true;
    this.isComposing = false;
    this.lastCompositionEndAt = 0;
    this.selectedIndex = 0;

    this.mountDom();
    this.refresh();

    // Auto-focus search input cleanly after mount.
    window.requestAnimationFrame(() => {
      if (this.inputEl && this.isOpenFlag) {
        this.inputEl.focus();
      }
    });
  }

  close(restoreFocus: boolean = true): void {
    if (!this.isOpenFlag) {
      return;
    }
    this.isOpenFlag = false;

    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    }
    this.cleanupFns = [];

    if (this.backdropEl && this.backdropEl.parentNode) {
      this.backdropEl.parentNode.removeChild(this.backdropEl);
    }

    this.backdropEl = null;
    this.inputEl = null;
    this.clearBtnEl = null;
    this.bannerAreaEl = null;
    this.sectionLabelEl = null;
    this.listEl = null;
    this.footerEl = null;
    this.items = [];
    this.selectedIndex = 0;
    this.renderSeq += 1;

    if (restoreFocus && this.previousFocusedEl && document.contains(this.previousFocusedEl)) {
      try {
        this.previousFocusedEl.focus();
      } catch {
        // ignore
      }
    }
    this.previousFocusedEl = null;
    this.callbacks.onClosed?.();
  }

  refresh(): void {
    if (!this.isOpenFlag || !this.inputEl) {
      return;
    }

    const strings = this.getStrings();
    this.inputEl.placeholder = strings.placeholder;

    const query = this.inputEl.value;
    if (this.clearBtnEl) {
      this.clearBtnEl.style.display = query.length > 0 ? "inline-flex" : "none";
    }

    this.renderBanners(strings);
    this.renderFooter(strings);

    const seq = ++this.renderSeq;
    void this.callbacks
      .queryItems(query)
      .then((results) => {
        if (!this.isOpenFlag || seq !== this.renderSeq) {
          return;
        }
        this.items = results;
        if (this.selectedIndex >= this.items.length) {
          this.selectedIndex = Math.max(0, this.items.length - 1);
        }
        this.renderSectionAndList(query, this.getStrings());
      })
      .catch(() => {
        // errors are surfaced through controller state/banners
      });
  }

  private mountDom(): void {
    const strings = this.getStrings();

    const backdrop = document.createElement("div");
    backdrop.className = "tqs-backdrop";
    backdrop.setAttribute("role", "presentation");

    const dialog = document.createElement("div");
    dialog.className = "tqs-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "Trilium Quick Search");

    // Header with search input & utility actions
    const header = document.createElement("div");
    header.className = "tqs-header";

    const searchIcon = document.createElement("span");
    searchIcon.className = "tqs-search-icon bx bx-search";
    searchIcon.setAttribute("aria-hidden", "true");

    const input = document.createElement("input");
    input.type = "text";
    input.className = "tqs-input";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = strings.placeholder;

    const headerActions = document.createElement("div");
    headerActions.className = "tqs-header-actions";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "tqs-icon-btn";
    clearBtn.style.display = "none";
    clearBtn.title = "Clear";
    clearBtn.setAttribute("aria-label", "Clear");
    const clearIcon = document.createElement("span");
    clearIcon.className = "bx bx-x";
    clearBtn.appendChild(clearIcon);

    const rebuildBtn = document.createElement("button");
    rebuildBtn.type = "button";
    rebuildBtn.className = "tqs-icon-btn";
    rebuildBtn.title = strings.rebuildIndexTitle;
    rebuildBtn.setAttribute("aria-label", strings.rebuildIndexTitle);
    const rebuildIcon = document.createElement("span");
    rebuildIcon.className = "bx bx-refresh";
    rebuildBtn.appendChild(rebuildIcon);

    const clearHistoryBtn = document.createElement("button");
    clearHistoryBtn.type = "button";
    clearHistoryBtn.className = "tqs-icon-btn";
    clearHistoryBtn.title = strings.clearHistoryTitle;
    clearHistoryBtn.setAttribute("aria-label", strings.clearHistoryTitle);
    const clearHistIcon = document.createElement("span");
    clearHistIcon.className = "bx bx-history";
    clearHistoryBtn.appendChild(clearHistIcon);

    headerActions.appendChild(clearBtn);
    headerActions.appendChild(rebuildBtn);
    headerActions.appendChild(clearHistoryBtn);

    header.appendChild(searchIcon);
    header.appendChild(input);
    header.appendChild(headerActions);

    const bannerArea = document.createElement("div");
    const sectionLabel = document.createElement("div");
    sectionLabel.className = "tqs-section-label";

    const list = document.createElement("ul");
    list.className = "tqs-list";
    list.setAttribute("role", "listbox");

    const footer = document.createElement("div");
    footer.className = "tqs-footer";

    dialog.appendChild(header);
    dialog.appendChild(bannerArea);
    dialog.appendChild(sectionLabel);
    dialog.appendChild(list);
    dialog.appendChild(footer);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    this.backdropEl = backdrop;
    this.inputEl = input;
    this.clearBtnEl = clearBtn;
    this.bannerAreaEl = bannerArea;
    this.sectionLabelEl = sectionLabel;
    this.listEl = list;
    this.footerEl = footer;

    // Event bindings with explicit cleanup tracking
    const addListener = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | Document | Window,
      type: K | string,
      handler: EventListener,
      options?: boolean | AddEventListenerOptions
    ) => {
      el.addEventListener(type, handler, options);
      this.cleanupFns.push(() => el.removeEventListener(type, handler, options));
    };

    addListener(backdrop, "mousedown", (ev) => {
      if (ev.target === backdrop) {
        this.close(true);
      }
    });

    addListener(input, "compositionstart", () => {
      this.isComposing = true;
    });

    addListener(input, "compositionend", () => {
      this.isComposing = false;
      this.lastCompositionEndAt = Date.now();
      this.selectedIndex = 0;
      this.refresh();
    });

    addListener(input, "input", () => {
      this.selectedIndex = 0;
      this.refresh();
    });

    addListener(clearBtn, "click", () => {
      if (this.inputEl) {
        this.inputEl.value = "";
        this.selectedIndex = 0;
        this.refresh();
        this.inputEl.focus();
      }
    });

    addListener(rebuildBtn, "click", () => {
      void this.callbacks.onRebuildIndex().then(() => {
        this.refresh();
        this.inputEl?.focus();
      });
    });

    addListener(clearHistoryBtn, "click", () => {
      void this.callbacks.onClearHistory().then(() => {
        this.refresh();
        this.inputEl?.focus();
      });
    });

    // Capture keydown globally while modal is open so keyboard navigation works reliably
    addListener(
      window,
      "keydown",
      (ev: Event) => {
        this.handleKeyDown(ev as KeyboardEvent);
      },
      true
    );
  }

  private handleKeyDown(ev: KeyboardEvent): void {
    if (!this.isOpenFlag) {
      return;
    }

    // Never intercept IME composition candidate confirmation/navigation.
    const isImeActive =
      this.isComposing ||
      ev.isComposing ||
      ev.keyCode === 229 ||
      ev.key === "Process";
    if (isImeActive) {
      return;
    }

    // Guard against Chromium/WebKit macOS quirk firing Enter immediately on compositionend tick.
    if (ev.key === "Enter" && Date.now() - this.lastCompositionEndAt < 40) {
      return;
    }

    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      this.close(true);
      return;
    }

    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      ev.stopPropagation();
      this.moveSelection(1);
      return;
    }

    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      ev.stopPropagation();
      this.moveSelection(-1);
      return;
    }

    if (ev.key === "Enter") {
      ev.preventDefault();
      ev.stopPropagation();
      const target = this.items[this.selectedIndex];
      if (!target) {
        return;
      }

      const primaryMod = this.isMac ? ev.metaKey || ev.ctrlKey : ev.ctrlKey;
      let mode: OpenTargetMode = "current";
      if (primaryMod && ev.shiftKey) {
        mode = "background-tab";
      } else if (primaryMod) {
        mode = "new-tab";
      }
      void this.activateItem(target, mode);
    }
  }

  private moveSelection(delta: number): void {
    if (this.items.length === 0) {
      return;
    }
    const next = (this.selectedIndex + delta + this.items.length) % this.items.length;
    this.selectedIndex = next;
    this.updateSelectionDom();
  }

  private updateSelectionDom(): void {
    if (!this.listEl) {
      return;
    }
    const children = this.listEl.children;
    for (let i = 0; i < children.length; i++) {
      const el = children[i] as HTMLElement;
      const isSelected = i === this.selectedIndex;
      el.classList.toggle("tqs-item--selected", isSelected);
      el.setAttribute("aria-selected", isSelected ? "true" : "false");
      if (isSelected) {
        el.scrollIntoView({ block: "nearest" });
      }
    }
  }

  private async activateItem(item: SearchResultItem, mode: OpenTargetMode): Promise<void> {
    this.close(false);
    await this.callbacks.onOpenNote(item, mode);
  }

  private renderBanners(strings: UiStrings): void {
    if (!this.bannerAreaEl) {
      return;
    }
    this.bannerAreaEl.textContent = "";
    const state = this.callbacks.getState();

    if (state.errorMessage) {
      const errBanner = document.createElement("div");
      errBanner.className = "tqs-banner tqs-banner--error";
      const text = document.createElement("span");
      text.textContent = `${strings.errorTitle}: ${state.errorMessage}`;
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "tqs-retry-btn";
      retryBtn.textContent = strings.retryButton;
      retryBtn.addEventListener("click", () => {
        void this.callbacks.onRetryInit().then(() => this.refresh());
      });
      errBanner.appendChild(text);
      errBanner.appendChild(retryBtn);
      this.bannerAreaEl.appendChild(errBanner);
    }

    if (state.isBuilding) {
      const progressBanner = document.createElement("div");
      progressBanner.className = "tqs-banner";
      progressBanner.textContent = strings.indexingMessage(
        state.progressProcessed,
        state.progressTotal
      );
      this.bannerAreaEl.appendChild(progressBanner);
    }

    if (state.duplicateInstallCount > 1) {
      const warnBanner = document.createElement("div");
      warnBanner.className = "tqs-banner tqs-banner--warning";
      warnBanner.textContent = strings.duplicateWarning;
      this.bannerAreaEl.appendChild(warnBanner);
    }

    if (!state.hasNativeLauncher && !state.errorMessage) {
      const launcherBanner = document.createElement("div");
      launcherBanner.className = "tqs-banner";
      const text = document.createElement("span");
      text.textContent = strings.launcherMissingBanner;
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "tqs-retry-btn";
      addBtn.textContent = strings.addLauncherButton;
      addBtn.addEventListener("click", () => {
        void this.callbacks.onAddToLaunchbar().then(() => this.refresh());
      });
      launcherBanner.appendChild(text);
      launcherBanner.appendChild(addBtn);
      this.bannerAreaEl.appendChild(launcherBanner);
    }
  }

  private renderSectionAndList(query: string, strings: UiStrings): void {
    if (!this.sectionLabelEl || !this.listEl) {
      return;
    }

    const config = this.callbacks.getConfig();
    const state = this.callbacks.getState();
    const trimmed = query.trim();

    if (!trimmed) {
      this.sectionLabelEl.textContent = config.showRecentNotes ? strings.recentHeading : "";
      this.sectionLabelEl.style.display = config.showRecentNotes ? "block" : "none";
    } else {
      this.sectionLabelEl.textContent = strings.resultsHeading(
        this.items.length,
        state.indexedCount
      );
      this.sectionLabelEl.style.display = "block";
    }

    this.listEl.textContent = "";

    if (this.items.length === 0) {
      const empty = document.createElement("li");
      empty.className = "tqs-empty";
      if (!state.isReady && state.isBuilding) {
        empty.textContent = strings.loadingMessage;
      } else if (!trimmed) {
        empty.textContent = strings.emptyRecent;
      } else {
        empty.textContent = strings.emptyResults(trimmed);
      }
      this.listEl.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    this.items.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = index === this.selectedIndex ? "tqs-item tqs-item--selected" : "tqs-item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", index === this.selectedIndex ? "true" : "false");

      const icon = document.createElement("span");
      icon.className = `tqs-item-icon ${item.note.iconClass || "bx bx-note"}`;
      icon.setAttribute("aria-hidden", "true");

      const body = document.createElement("div");
      body.className = "tqs-item-body";

      const titleRow = document.createElement("div");
      titleRow.className = "tqs-item-title-row";

      const titleSpan = document.createElement("span");
      titleSpan.className = "tqs-item-title";
      appendHighlightedText(
        titleSpan,
        item.note.title,
        config.enableHighlight ? item.matchRanges : []
      );
      titleRow.appendChild(titleSpan);

      if (item.note.isCloned || item.note.isArchived || item.note.isProtected) {
        const badges = document.createElement("span");
        badges.className = "tqs-badges";
        if (item.note.isCloned) {
          const b = document.createElement("span");
          b.className = "tqs-badge";
          b.textContent = strings.badgeCloned(item.note.cloneCount);
          badges.appendChild(b);
        }
        if (item.note.isArchived) {
          const b = document.createElement("span");
          b.className = "tqs-badge";
          b.textContent = strings.badgeArchived;
          badges.appendChild(b);
        }
        if (item.note.isProtected) {
          const b = document.createElement("span");
          b.className = "tqs-badge";
          b.textContent = strings.badgeProtected;
          badges.appendChild(b);
        }
        titleRow.appendChild(badges);
      }

      body.appendChild(titleRow);

      if (config.showNotePath && item.note.pathDisplay) {
        const pathEl = document.createElement("div");
        pathEl.className = "tqs-item-path";
        pathEl.textContent = item.note.pathDisplay;
        body.appendChild(pathEl);
      }

      li.appendChild(icon);
      li.appendChild(body);

      li.addEventListener("mouseenter", () => {
        if (this.selectedIndex !== index) {
          this.selectedIndex = index;
          this.updateSelectionDom();
        }
      });

      // Prevent browser auto-scroll on middle-click mousedown.
      li.addEventListener("mousedown", (ev) => {
        if (ev.button === 1) {
          ev.preventDefault();
        }
      });

      li.addEventListener("click", (ev) => {
        if (ev.button !== 0) {
          return;
        }
        ev.preventDefault();
        const primaryMod = this.isMac ? ev.metaKey || ev.ctrlKey : ev.ctrlKey;
        const mode: OpenTargetMode = primaryMod ? "new-tab" : "current";
        void this.activateItem(item, mode);
      });

      li.addEventListener("auxclick", (ev) => {
        if (ev.button === 1) {
          ev.preventDefault();
          void this.activateItem(item, "background-tab");
        }
      });

      frag.appendChild(li);
    });

    this.listEl.appendChild(frag);
  }

  private renderFooter(strings: UiStrings): void {
    if (!this.footerEl) {
      return;
    }
    this.footerEl.textContent = "";

    const hints = document.createElement("div");
    hints.className = "tqs-hints";
    for (const hint of [
      strings.hintSelect,
      strings.hintOpen,
      strings.hintNewTab,
      strings.hintBgTab,
      strings.hintClose
    ]) {
      const span = document.createElement("span");
      span.className = "tqs-hint";
      const kbd = document.createElement("kbd");
      kbd.className = "tqs-kbd";
      kbd.textContent = hint.keys;
      span.appendChild(kbd);
      span.appendChild(document.createTextNode(hint.label));
      hints.appendChild(span);
    }

    this.footerEl.appendChild(hints);
  }
}
