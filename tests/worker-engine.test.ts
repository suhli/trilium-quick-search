import { build as esbuild } from "esbuild";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/core/config.js";
import type { NoteRecord } from "../src/core/types.js";
import { SearchEngineClient } from "../src/plugin/search-engine-client.js";

function makeRecord(noteId: string, title: string, pathDisplay = "Work"): NoteRecord {
  return {
    noteId,
    title,
    notePath: `root/${noteId}`,
    parentPathTitles: [pathDisplay],
    pathDisplay,
    iconClass: "bx bx-note",
    type: "text",
    mime: "text/html",
    isArchived: false,
    isProtected: false,
    isCloned: false,
    cloneCount: 1,
    dateModified: "2026-12-09T00:00:00.000Z"
  };
}

async function compileWorkerCode(): Promise<string> {
  const res = await esbuild({
    entryPoints: [path.resolve("src/plugin/search-worker.ts")],
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: ["es2022"],
    minify: true
  });
  return res.outputFiles[0]!.text;
}

describe("SearchEngineClient (Web Worker + CSP inline fallback)", () => {
  it("falls back cleanly to inline-fallback when Web Worker API is unavailable and supports full lifecycle", async () => {
    const workerCode = await compileWorkerCode();
    const client = new SearchEngineClient(workerCode);

    const progress: number[] = [];
    const res = await client.replaceAll(
      [
        makeRecord("n1", "微信机器人开发"),
        makeRecord("n2", "重庆银行接口文档"),
        makeRecord("n3", "API Design Guide")
      ],
      {
        chunkSize: 2,
        onProgress: ({ processed }) => progress.push(processed)
      }
    );

    expect(client.mode).toBe("inline-fallback");
    expect(res.completed).toBe(true);
    expect(res.size).toBe(3);
    expect(client.isReady).toBe(true);
    expect(progress.length).toBeGreaterThanOrEqual(1);

    const hits = await client.search("wxjqr", DEFAULT_CONFIG, []);
    expect(hits.map((h) => h.note.noteId)).toEqual(["n1"]);

    const poly = await client.search("cqyh", DEFAULT_CONFIG, []);
    expect(poly.map((h) => h.note.noteId)).toEqual(["n2"]);

    // Incremental rename & delete
    await client.upsertNotes([makeRecord("n1", "飞书机器人开发")]);
    expect((await client.search("wxjqr", DEFAULT_CONFIG, [])).length).toBe(0);
    expect((await client.search("fsjqr", DEFAULT_CONFIG, [])).map((h) => h.note.noteId)).toEqual([
      "n1"
    ]);

    await client.removeNotes(["n3"]);
    expect(client.size).toBe(2);

    const recent = await client.getRecentResults(
      [
        { noteId: "n2", lastOpenedAt: 2000 },
        { noteId: "n1", lastOpenedAt: 1000 }
      ],
      DEFAULT_CONFIG
    );
    expect(recent.map((r) => r.note.noteId)).toEqual(["n2", "n1"]);

    client.dispose();
  });

  it("uses real Web Worker transport with ping handshake, URL revocation, and terminate on dispose", async () => {
    const workerCode = await compileWorkerCode();

    let revokedUrl: string | null = null;
    let terminated = false;
    const origWorker = globalThis.Worker;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    class MockBrowserWorker {
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      onerror: ((ev: { message?: string }) => void) | null = null;
      private innerSelf: {
        postMessage: (msg: unknown) => void;
        onmessage: ((ev: { data: unknown }) => void) | null;
      };

      constructor(_url: string) {
        this.innerSelf = {
          postMessage: (msg: unknown) => {
            queueMicrotask(() => this.onmessage?.({ data: msg }));
          },
          onmessage: null
        };
        new Function("self", workerCode)(this.innerSelf);
      }

      postMessage(msg: unknown) {
        queueMicrotask(() => this.innerSelf.onmessage?.({ data: msg }));
      }

      terminate() {
        terminated = true;
        this.innerSelf.onmessage = null;
      }
    }

    try {
      (globalThis as unknown as { Worker: unknown }).Worker = MockBrowserWorker;
      URL.createObjectURL = () => "blob:tqs-mock-worker";
      URL.revokeObjectURL = (url: string) => {
        revokedUrl = url;
      };

      const client = new SearchEngineClient(workerCode);
      await client.replaceAll([makeRecord("w1", "微信机器人开发")]);

      expect(client.mode).toBe("web-worker");
      expect(revokedUrl).toBe("blob:tqs-mock-worker");

      const hits = await client.search("weixin机器人", DEFAULT_CONFIG, []);
      expect(hits.map((h) => h.note.noteId)).toEqual(["w1"]);

      client.dispose();
      expect(terminated).toBe(true);
    } finally {
      (globalThis as unknown as { Worker: unknown }).Worker = origWorker;
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
