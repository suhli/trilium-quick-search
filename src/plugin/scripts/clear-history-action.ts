import { getUiStrings, isMacPlatform, resolveLocale } from "../i18n.js";
import type { TriliumFrontendApi } from "../trilium-api.js";

const frontendApi = (
  typeof api !== "undefined" ? api : (globalThis as unknown as { api?: TriliumFrontendApi }).api
) as TriliumFrontendApi | undefined;
const controller = typeof window !== "undefined" ? window.__triliumQuickSearch : undefined;

if (controller && typeof controller.clearHistory === "function") {
  void controller.clearHistory();
} else if (frontendApi && typeof frontendApi.showMessage === "function") {
  const strings = getUiStrings(resolveLocale("auto"), isMacPlatform());
  frontendApi.showMessage(strings.notReadyNotice);
}
