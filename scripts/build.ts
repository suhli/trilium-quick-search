import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { build as esbuild, type Plugin } from "esbuild";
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

function splitToChunkedStringLiteral(source: string, maxChunkChars: number = 300): string {
  const chunks: string[] = [];
  for (let i = 0; i < source.length; i += maxChunkChars) {
    chunks.push(JSON.stringify(source.slice(i, i + maxChunkChars)));
  }
  return `[\n${chunks.join(",\n")}\n].join("")`;
}

async function bundleSearchWorkerCode(): Promise<string> {
  const entryPath = path.join(ROOT_DIR, "src/plugin/search-worker.ts");
  const result = await esbuild({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    charset: "utf8",
    minify: true,
    legalComments: "none"
  });
  const code = result.outputFiles[0]?.text ?? "";
  fs.writeFileSync(path.join(SCRIPTS_OUT_DIR, "search-worker.js"), code, "utf8");
  return code;
}

function createVirtualWorkerPlugin(workerCode: string): Plugin {
  const virtualId = "virtual:search-worker-code";
  return {
    name: "virtual-search-worker-code",
    setup(buildApi) {
      buildApi.onResolve({ filter: /^virtual:search-worker-code$/ }, () => ({
        path: virtualId,
        namespace: "tqs-virtual"
      }));
      buildApi.onLoad({ filter: /.*/, namespace: "tqs-virtual" }, () => ({
        contents: `export const SEARCH_WORKER_CODE = ${splitToChunkedStringLiteral(workerCode, 300)};`,
        loader: "js"
      }));
    }
  };
}

async function bundleScript(
  entryRelativePath: string,
  outFileName: string,
  options: { platform: "browser" | "node"; minify: boolean; plugins?: Plugin[] }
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
    // Keep newlines so CodeMirror never freezes if a user opens the script note in Trilium.
    minifyWhitespace: false,
    minifyIdentifiers: options.minify,
    minifySyntax: options.minify,
    legalComments: "none",
    plugins: options.plugins,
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

  const workerCode = await bundleSearchWorkerCode();
  const workerPlugin = createVirtualWorkerPlugin(workerCode);

  const [runtimeJs, launcherActionJs, setupUpgradeJs, rebuildIndexJs, clearHistoryJs] =
    await Promise.all([
      bundleScript("src/plugin/runtime.ts", "quick-search-runtime.js", {
        platform: "browser",
        minify: true,
        plugins: [workerPlugin]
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

  const maxLineLen = Math.max(...runtimeJs.split("\n").map((l) => l.length));
  console.log(`[build] Search worker:  ${(Buffer.byteLength(workerCode) / 1024).toFixed(1)} KB`);
  console.log(
    `[build] Runtime bundle: ${(Buffer.byteLength(runtimeJs) / 1024).toFixed(1)} KB (max line: ${maxLineLen} chars)`
  );
  console.log(`[build] Plugin ZIP:     ${zipOutPath} (${(zipBuffer.length / 1024).toFixed(1)} KB)`);
  console.log(`[build] SHA256:         ${sha256}`);
}

main().catch((err) => {
  console.error("[build] Failed:", err);
  process.exitCode = 1;
});
