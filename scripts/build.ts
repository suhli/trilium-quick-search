import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import JSZip from "jszip";
import { PLUGIN_ID } from "../src/core/constants.js";
import { buildTriliumZipPackage } from "./zip-manifest.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const SCRIPTS_OUT_DIR = path.join(DIST_DIR, "scripts");

interface PackageJson {
  version: string;
}

async function bundleScript(
  entryRelativePath: string,
  outFileName: string,
  options: { platform: "browser" | "node"; minify: boolean }
): Promise<string> {
  const entryPath = path.join(ROOT_DIR, entryRelativePath);
  const outPath = path.join(SCRIPTS_OUT_DIR, outFileName);

  await esbuild({
    entryPoints: [entryPath],
    outfile: outPath,
    bundle: true,
    format: "cjs",
    platform: options.platform,
    target: ["es2022"],
    charset: "utf8",
    minify: options.minify,
    legalComments: "none",
    logOverride: {
      "commonjs-variable-in-esm": "silent"
    },
    banner: {
      js: `/* ${PLUGIN_ID} - bundled for TriliumNext 0.108.0+ */`
    }
  });

  return fs.readFileSync(outPath, "utf8");
}

async function main(): Promise<void> {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")
  ) as PackageJson;
  const version = pkg.version;

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(SCRIPTS_OUT_DIR, { recursive: true });

  console.log(`[build] Bundling ${PLUGIN_ID} v${version}...`);

  const [runtimeJs, launcherActionJs, setupUpgradeJs, rebuildIndexJs, clearHistoryJs] =
    await Promise.all([
      bundleScript("src/plugin/runtime.ts", "quick-search-runtime.js", {
        platform: "browser",
        minify: true
      }),
      bundleScript("src/plugin/scripts/launcher-action.ts", "quick-search-launcher-action.js", {
        platform: "browser",
        minify: false
      }),
      bundleScript("src/plugin/scripts/setup-upgrade.ts", "setup-upgrade-plugin.js", {
        platform: "node",
        minify: false
      }),
      bundleScript("src/plugin/scripts/rebuild-index-action.ts", "rebuild-search-index.js", {
        platform: "browser",
        minify: false
      }),
      bundleScript("src/plugin/scripts/clear-history-action.ts", "clear-recent-history.js", {
        platform: "browser",
        minify: false
      })
    ]);

  const pkgData = buildTriliumZipPackage(
    {
      runtimeJs,
      launcherActionJs,
      setupUpgradeJs,
      rebuildIndexJs,
      clearHistoryJs
    },
    version
  );

  const zip = new JSZip();
  for (const file of pkgData.files) {
    zip.file(file.zipPath, file.content);
  }

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 }
  });

  const zipFileName = `${PLUGIN_ID}-v${version}.zip`;
  const zipOutPath = path.join(DIST_DIR, zipFileName);
  fs.writeFileSync(zipOutPath, zipBuffer);

  const sha256 = crypto.createHash("sha256").update(zipBuffer).digest("hex");
  const checksumPath = path.join(DIST_DIR, `${zipFileName}.sha256`);
  fs.writeFileSync(checksumPath, `${sha256}  ${zipFileName}\n`, "utf8");

  console.log(`[build] Runtime bundle: ${(Buffer.byteLength(runtimeJs) / 1024).toFixed(1)} KB`);
  console.log(`[build] Plugin ZIP:     ${zipOutPath} (${(zipBuffer.length / 1024).toFixed(1)} KB)`);
  console.log(`[build] SHA256:         ${sha256}`);
}

main().catch((err) => {
  console.error("[build] Failed:", err);
  process.exitCode = 1;
});
