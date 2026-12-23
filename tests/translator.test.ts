import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationProvider } from "../src/providers/types.js";
import { translateLocales } from "../src/translator/translator.js";

function createMockProvider(
  transform: (text: string, targetLocale: string, key: string) => string | undefined = (
    text,
    locale
  ) => `[${locale}] ${text}`
) {
  const batches: Array<{
    entries: Record<string, string>;
    sourceLocale: string;
    targetLocale: string;
  }> = [];

  const translateBatch = vi.fn(
    async ({
      entries,
      sourceLocale,
      targetLocale,
    }: {
      entries: Record<string, string>;
      sourceLocale: string;
      targetLocale: string;
    }): Promise<Record<string, string>> => {
      batches.push({ entries: { ...entries }, sourceLocale, targetLocale });
      const out: Record<string, string> = {};
      for (const [key, value] of Object.entries(entries)) {
        const mapped = transform(value, targetLocale, key);
        if (mapped !== undefined) {
          out[key] = mapped;
        }
      }
      return out;
    }
  );

  const provider: TranslationProvider = {
    name: "mock",
    translateBatch,
  };

  return { provider, translateBatch, batches };
}

async function readJson(filePath: string): Promise<Record<string, unknown>> {
  return JSON.parse(await fs.readFile(filePath, "utf-8")) as Record<string, unknown>;
}

describe("translateLocales", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-translate-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("throws when the source locale file does not exist", async () => {
    const { provider } = createMockProvider();

    await expect(
      translateLocales({
        localesDir: tempDir,
        sourceLocale: "en",
        targetLocales: ["es"],
        provider,
        batchSize: 10,
      })
    ).rejects.toThrow();
  });

  it("translates a missing target locale into nested JSON and reports progress", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({
        auth: { login: "Sign in", title: "Welcome" },
        common: { save: "Save" },
      }),
      "utf-8"
    );

    const { provider, translateBatch } = createMockProvider();
    const progress: Array<[string, number, number]> = [];

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
      onProgress: (locale, done, total) => progress.push([locale, done, total]),
    });

    expect(translateBatch).toHaveBeenCalledTimes(1);
    expect(progress).toEqual([["es", 3, 3]]);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      locale: "es",
      translatedCount: 3,
      skippedCount: 0,
    });

    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson).toEqual({
      auth: { login: "[es] Sign in", title: "[es] Welcome" },
      common: { save: "[es] Save" },
    });
  });

  it("only translates missing keys incrementally and skips provider when up-to-date", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({
        common: { save: "Save", cancel: "Cancel" },
      }),
      "utf-8"
    );
    await fs.writeFile(
      path.join(tempDir, "es.json"),
      JSON.stringify({
        common: { save: "Guardar" },
      }),
      "utf-8"
    );

    const { provider, batches, translateBatch } = createMockProvider();

    const first = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
    });

    expect(batches).toHaveLength(1);
    expect(batches[0].entries).toEqual({ "common.cancel": "Cancel" });
    expect(first[0]).toMatchObject({
      locale: "es",
      translatedCount: 1,
      skippedCount: 1,
    });

    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson).toEqual({
      common: { save: "Guardar", cancel: "[es] Cancel" },
    });

    translateBatch.mockClear();
    const second = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
    });

    expect(translateBatch).not.toHaveBeenCalled();
    expect(second[0]).toMatchObject({
      locale: "es",
      translatedCount: 0,
      skippedCount: 2,
    });
  });

  it("re-translates existing keys when force is true and records previous values", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({
        greeting: "Hello",
        farewell: "Goodbye",
      }),
      "utf-8"
    );
    await fs.writeFile(
      path.join(tempDir, "es.json"),
      JSON.stringify({
        greeting: "Hola",
      }),
      "utf-8"
    );

    const { provider, batches } = createMockProvider((text) =>
      text === "Hello" ? "Hola nuevo" : "Adiós"
    );

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
      force: true,
    });

    expect(batches).toHaveLength(1);
    expect(Object.keys(batches[0].entries).sort()).toEqual(["farewell", "greeting"]);
    expect(results[0]).toMatchObject({
      locale: "es",
      translatedCount: 2,
      skippedCount: 0,
    });
    expect(results[0].previews).toEqual([]);
    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson).toEqual({
      greeting: "Hola nuevo",
      farewell: "Adiós",
    });
  });

  it("splits translations into chunks according to batchSize", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({
        k1: "One",
        k2: "Two",
        k3: "Three",
        k4: "Four",
        k5: "Five",
      }),
      "utf-8"
    );

    const { provider, batches } = createMockProvider();
    const progress: number[] = [];

    await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["fr"],
      provider,
      batchSize: 2,
      onProgress: (_locale, done) => progress.push(done),
    });

    expect(batches.map((b) => Object.keys(b.entries).length)).toEqual([2, 2, 1]);
    expect(progress).toEqual([2, 4, 5]);
  });

  it("previews translations in dryRun without creating or modifying target files", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ home: { title: "Home" } }),
      "utf-8"
    );
    const existingFr = JSON.stringify({ home: { title: "Ancien" } }, null, 2);
    const frPath = path.join(tempDir, "fr.json");
    await fs.writeFile(frPath, existingFr, "utf-8");

    const { provider } = createMockProvider();

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es", "fr"],
      provider,
      batchSize: 40,
      force: true,
      dryRun: true,
    });

    expect(results.map((r) => r.locale)).toEqual(["es", "fr"]);
    expect(results[0].previews).toEqual([
      { key: "home.title", source: "Home", translated: "[es] Home" },
    ]);
    expect(results[1].previews).toEqual([
      {
        key: "home.title",
        source: "Home",
        previous: "Ancien",
        translated: "[fr] Home",
      },
    ]);

    await expect(fs.access(path.join(tempDir, "es.json"))).rejects.toThrow();
    expect(await fs.readFile(frPath, "utf-8")).toBe(existingFr);
  });

  it("handles keys dropped by the provider without crashing", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ kept: "Keep me", dropped: "Fallback me" }),
      "utf-8"
    );

    const { provider } = createMockProvider((text, _locale, key) =>
      key === "dropped" ? undefined : `[es] ${text}`
    );

    await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
    });

    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson.kept).toBe("[es] Keep me");
    expect(esJson.dropped).toBe("Fallback me");
  });
});