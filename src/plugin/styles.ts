export const STYLE_ELEMENT_ID = "tqs-quick-search-styles";

export const QUICK_SEARCH_CSS = `
.tqs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10050;
  background: rgba(0, 0, 0, 0.42);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: min(12vh, 96px) 16px 24px;
  box-sizing: border-box;
  font-family: var(--main-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
}

.tqs-dialog {
  width: min(680px, 100%);
  max-height: min(76vh, 640px);
  display: flex;
  flex-direction: column;
  background: var(--modal-background-color, var(--main-background-color, #ffffff));
  color: var(--main-text-color, #222222);
  border: 1px solid var(--main-border-color, rgba(128, 128, 128, 0.35));
  border-radius: 10px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.32);
  overflow: hidden;
  box-sizing: border-box;
}

.tqs-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--main-border-color, rgba(128, 128, 128, 0.25));
  background: var(--accented-background-color, var(--modal-background-color, var(--main-background-color, #f8f9fa)));
}

.tqs-search-icon {
  font-size: 20px;
  color: var(--muted-text-color, #777777);
  flex-shrink: 0;
  line-height: 1;
}

.tqs-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--input-text-color, var(--main-text-color, #222222));
  font-size: 15px;
  line-height: 1.45;
  padding: 2px 0;
}

.tqs-input::placeholder {
  color: var(--muted-text-color, #888888);
  opacity: 0.85;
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
  color: var(--muted-text-color, #777777);
  cursor: pointer;
  font-size: 16px;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.tqs-icon-btn:hover {
  background: var(--hover-item-background-color, rgba(128, 128, 128, 0.16));
  color: var(--hover-item-text-color, var(--main-text-color, #222222));
}

.tqs-icon-btn:focus-visible {
  outline: 2px solid var(--active-item-background-color, #3b82f6);
  outline-offset: 1px;
}

.tqs-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 14px;
  font-size: 12px;
  border-bottom: 1px solid var(--main-border-color, rgba(128, 128, 128, 0.2));
  background: var(--accented-background-color, rgba(128, 128, 128, 0.08));
  color: var(--muted-text-color, #666666);
}

.tqs-banner--warning {
  color: #b45309;
  background: rgba(245, 158, 11, 0.12);
}

.tqs-banner--error {
  color: #dc2626;
  background: rgba(220, 38, 38, 0.1);
}

.tqs-retry-btn {
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  cursor: pointer;
  flex-shrink: 0;
}

.tqs-section-label {
  padding: 6px 14px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--muted-text-color, #777777);
  user-select: none;
}

.tqs-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 6px 6px;
  margin: 0;
  list-style: none;
  min-height: 120px;
}

.tqs-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
  user-select: none;
  color: var(--main-text-color, #222222);
  transition: background-color 0.08s ease;
}

.tqs-item:hover {
  background: var(--hover-item-background-color, rgba(128, 128, 128, 0.14));
  color: var(--hover-item-text-color, var(--main-text-color, #222222));
}

.tqs-item--selected,
.tqs-item--selected:hover {
  background: var(--active-item-background-color, #3b82f6);
  color: var(--active-item-text-color, #ffffff);
}

.tqs-item-icon {
  font-size: 17px;
  width: 20px;
  text-align: center;
  margin-top: 1px;
  flex-shrink: 0;
  opacity: 0.85;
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
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tqs-item-title mark.tqs-mark {
  background: rgba(250, 204, 21, 0.38);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
  font-weight: 700;
}

.tqs-item--selected .tqs-item-title mark.tqs-mark {
  background: rgba(255, 255, 255, 0.28);
  color: inherit;
  text-decoration: underline;
}

.tqs-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.tqs-badge {
  font-size: 10px;
  line-height: 1.2;
  padding: 1px 5px;
  border-radius: 999px;
  border: 1px solid currentColor;
  opacity: 0.72;
}

.tqs-item-path {
  font-size: 12px;
  line-height: 1.3;
  color: var(--muted-text-color, #777777);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tqs-item--selected .tqs-item-path {
  color: var(--active-item-text-color, #ffffff);
  opacity: 0.82;
}

.tqs-empty {
  padding: 36px 18px;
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
  padding: 8px 14px;
  border-top: 1px solid var(--main-border-color, rgba(128, 128, 128, 0.25));
  background: var(--accented-background-color, var(--modal-background-color, var(--main-background-color, #f8f9fa)));
  font-size: 11px;
  color: var(--muted-text-color, #777777);
  user-select: none;
}

.tqs-hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}

.tqs-hint {
  white-space: nowrap;
}
`;

export function ensureQuickSearchStyles(): void {
  if (typeof document === "undefined") {
    return;
  }
  if (document.getElementById(STYLE_ELEMENT_ID)) {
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
