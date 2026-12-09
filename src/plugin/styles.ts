export const STYLE_ELEMENT_ID = "tqs-quick-search-styles";

export const QUICK_SEARCH_CSS = `
.tqs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10050;
  background: color-mix(in srgb, var(--modal-backdrop-color, #000000) 52%, transparent);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(10vh, 88px) 16px 24px;
  box-sizing: border-box;
  font-family: var(--main-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
}

.tqs-dialog {
  --tqs-surface: var(--modal-background-color, var(--menu-background-color-no-backdrop, var(--main-background-color, #ffffff)));
  --tqs-border: color-mix(in srgb, var(--dropdown-border-color, var(--main-border-color, #888888)) 55%, transparent);
  --tqs-divider: color-mix(in srgb, var(--main-border-color, #888888) 26%, transparent);
  --tqs-accent: var(--link-color, #3b82f6);
  --tqs-hover-bg: color-mix(in srgb, var(--main-text-color, #888888) 7%, transparent);
  --tqs-selected-bg: color-mix(in srgb, var(--tqs-accent) 16%, transparent);
  --tqs-selected-border: color-mix(in srgb, var(--tqs-accent) 42%, transparent);

  width: min(700px, 100%);
  max-height: min(76vh, 640px);
  display: flex;
  flex-direction: column;
  background: var(--tqs-surface);
  color: var(--main-text-color, #222222);
  border: 1px solid var(--tqs-border);
  border-radius: var(--dropdown-border-radius, 10px);
  box-shadow: 0 16px 42px rgba(0, 0, 0, var(--dropdown-shadow-opacity, 0.36));
  overflow: hidden;
  box-sizing: border-box;
}

.tqs-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--tqs-divider);
  background: transparent;
}

.tqs-search-icon {
  font-size: 19px;
  color: var(--muted-text-color, #888888);
  flex-shrink: 0;
  line-height: 1;
}

/* Higher specificity + !important to override Trilium theme-next global input[type="text"]:focus rules */
.tqs-backdrop .tqs-dialog input.tqs-input,
.tqs-backdrop .tqs-dialog input.tqs-input:hover,
.tqs-backdrop .tqs-dialog input.tqs-input:focus {
  flex: 1;
  min-width: 0;
  margin: 0 !important;
  padding: 2px 0 !important;
  border: none !important;
  border-radius: 0 !important;
  outline: none !important;
  box-shadow: none !important;
  background: transparent !important;
  color: var(--main-text-color, #222222) !important;
  font-family: inherit;
  font-size: 15px;
  line-height: 1.45;
  caret-color: var(--tqs-accent);
}

.tqs-backdrop .tqs-dialog input.tqs-input::placeholder {
  color: var(--muted-text-color, #888888) !important;
  opacity: 0.72;
}

.tqs-header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.tqs-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--muted-text-color, #888888);
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.tqs-icon-btn:hover {
  background: var(--tqs-hover-bg);
  color: var(--main-text-color, #222222);
}

.tqs-icon-btn:focus-visible {
  outline: 2px solid var(--input-focus-outline-color, var(--tqs-accent));
  outline-offset: 1px;
}

.tqs-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 16px;
  font-size: 12px;
  border-bottom: 1px solid var(--tqs-divider);
  background: color-mix(in srgb, var(--main-text-color, #888888) 4%, transparent);
  color: var(--muted-text-color, #888888);
}

.tqs-banner--warning {
  color: var(--admonition-warning-accent-color, #d97706);
  background: color-mix(in srgb, var(--admonition-warning-accent-color, #f59e0b) 12%, transparent);
}

.tqs-banner--error {
  color: var(--dropdown-item-icon-destructive-color, #ef4444);
  background: color-mix(in srgb, var(--dropdown-item-icon-destructive-color, #ef4444) 12%, transparent);
}

.tqs-retry-btn {
  border: 1px solid color-mix(in srgb, currentColor 45%, transparent);
  background: transparent;
  color: inherit;
  border-radius: 5px;
  padding: 3px 9px;
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.12s ease;
}

.tqs-retry-btn:hover {
  background: color-mix(in srgb, currentColor 12%, transparent);
}

.tqs-section-label {
  padding: 8px 16px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--muted-text-color, #888888);
  opacity: 0.85;
  user-select: none;
}

.tqs-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 8px 8px;
  margin: 0;
  list-style: none;
  min-height: 140px;
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb-color, color-mix(in srgb, var(--main-text-color, #888888) 28%, transparent)) transparent;
}

.tqs-list::-webkit-scrollbar {
  width: 6px;
}

.tqs-list::-webkit-scrollbar-track {
  background: transparent;
}

.tqs-list::-webkit-scrollbar-thumb {
  background: var(--scrollbar-thumb-color, color-mix(in srgb, var(--main-text-color, #888888) 28%, transparent));
  border-radius: 3px;
}

.tqs-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  cursor: pointer;
  user-select: none;
  color: var(--main-text-color, #222222);
  transition: background-color 0.08s ease, border-color 0.08s ease;
}

.tqs-item:hover {
  background: var(--tqs-hover-bg);
}

.tqs-item--selected,
.tqs-item--selected:hover {
  background: var(--tqs-selected-bg);
  border-color: var(--tqs-selected-border);
  box-shadow: inset 3px 0 0 var(--tqs-accent);
  color: var(--main-text-color, #222222);
}

.tqs-item-icon {
  font-size: 17px;
  width: 20px;
  text-align: center;
  margin-top: 2px;
  flex-shrink: 0;
  color: var(--muted-text-color, #888888);
}

.tqs-item--selected .tqs-item-icon {
  color: var(--tqs-accent);
}

.tqs-item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tqs-item-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.tqs-item-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.38;
  color: var(--main-text-color, #222222);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tqs-item-title mark.tqs-mark {
  background: var(
    --note-list-view-search-result-highlight-background,
    color-mix(in srgb, var(--tqs-accent) 22%, transparent)
  );
  color: var(--note-list-view-search-result-highlight-color, var(--tqs-accent));
  border-radius: 3px;
  padding: 0 2px;
  font-weight: 600;
}

.tqs-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.tqs-badge {
  font-size: 10px;
  line-height: 1.25;
  padding: 1px 6px;
  border-radius: 999px;
  color: var(--muted-text-color, #888888);
  background: color-mix(in srgb, var(--main-text-color, #888888) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--main-text-color, #888888) 18%, transparent);
}

.tqs-item-path {
  font-size: 12px;
  line-height: 1.32;
  color: var(--muted-text-color, #888888);
  opacity: 0.85;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tqs-empty {
  padding: 40px 18px;
  text-align: center;
  font-size: 13px;
  color: var(--muted-text-color, #888888);
}

.tqs-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 14px;
  padding: 9px 16px;
  border-top: 1px solid var(--tqs-divider);
  background: color-mix(in srgb, var(--main-text-color, #888888) 3%, transparent);
  font-size: 11px;
  color: var(--muted-text-color, #888888);
  user-select: none;
}

.tqs-hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
}

.tqs-hint {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.tqs-kbd {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  font-family: var(--monospace-font-family, monospace);
  font-size: 10px;
  line-height: 1.4;
  color: var(--main-text-color, #222222);
  background: color-mix(in srgb, var(--main-text-color, #888888) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--main-text-color, #888888) 18%, transparent);
}
`;

export function ensureQuickSearchStyles(): void {
  if (typeof document === "undefined") {
    return;
  }
  const existing = document.getElementById(STYLE_ELEMENT_ID);
  if (existing) {
    if (existing.textContent !== QUICK_SEARCH_CSS) {
      existing.textContent = QUICK_SEARCH_CSS;
    }
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = QUICK_SEARCH_CSS;
  document.head.appendChild(style);
}

export function removeQuickSearchStyles(): void {
  if (typeof document === "undefined") {
    return;
  }
  const existing = document.getElementById(STYLE_ELEMENT_ID);
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }
}
