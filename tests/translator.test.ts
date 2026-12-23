import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationProvider } from "../src/providers/types.js";
import {
  extractPlaceholders,
  translateLocales,
  validatePlaceholders,
} from "../src/translator/translator.js";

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
describe("placeholder validation", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-placeholders-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("extracts and validates placeholders regardless of order, enforcing exact counts", () => {
    expect(extractPlaceholders("Hi {{user}}, {{count}} items ({{count}})")).toEqual([
      "{{count}}",
      "{{count}}",
      "{{user}}",
    ]);

    expect(
      validatePlaceholders("{{first}} then {{second}}", "{{second}} luego {{first}}").valid
    ).toBe(true);
    expect(validatePlaceholders("Hello {{name}}", "Hola {{nombre}}")).toEqual({
      valid: false,
      expected: ["{{name}}"],
      received: ["{{nombre}}"],
    });
    expect(validatePlaceholders("{{a}} and {{a}}", "{{a}}").valid).toBe(false);
    expect(validatePlaceholders("Save", "Guardar {{extra}}").valid).toBe(false);
  });

  it("falls back to source for new keys when placeholders mismatch", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({
        ok: "Hello {{name}}",
        renamed: "Welcome {{name}}",
        dropped: "Total: {{amount}}",
        hallucinated: "Save",
      }),
      "utf-8"
    );

    const { provider } = createMockProvider((_text, _locale, key) => {
      if (key === "ok") return "Hola {{name}}";
      if (key === "renamed") return "Bienvenido {{nombre}}";
      if (key === "dropped") return "Total:";
      return "Guardar {{id}}";
    });

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
    });

    expect(results[0].translatedCount).toBe(1);
    expect(results[0].placeholderFallbacks.map((f) => f.key).sort()).toEqual([
      "dropped",
      "hallucinated",
      "renamed",
    ]);

    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson).toEqual({
      ok: "Hola {{name}}",
      renamed: "Welcome {{name}}",
      dropped: "Total: {{amount}}",
      hallucinated: "Save",
    });
  });

  it("keeps previous translation on force when placeholder validation fails", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ welcome: "Hi {{name}}" }),
      "utf-8"
    );
    await fs.writeFile(
      path.join(tempDir, "es.json"),
      JSON.stringify({ welcome: "Hola {{name}}" }),
      "utf-8"
    );

    const { provider } = createMockProvider(() => "Saludos {{usuario}}");

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
      force: true,
    });

    expect(results[0].translatedCount).toBe(0);
    expect(results[0].placeholderFallbacks).toEqual([
      {
        key: "welcome",
        source: "Hi {{name}}",
        translated: "Saludos {{usuario}}",
        fallback: "Hola {{name}}",
        expected: ["{{name}}"],
        received: ["{{usuario}}"],
      },
    ]);

    const esJson = await readJson(path.join(tempDir, "es.json"));
    expect(esJson).toEqual({ welcome: "Hola {{name}}" });
  });

  it("reports placeholder fallbacks in dryRun without modifying target files", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ msg: "Left: {{count}}" }),
      "utf-8"
    );

    const { provider } = createMockProvider(() => "Quedan:");

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      provider,
      batchSize: 40,
      dryRun: true,
    });

    expect(results[0].placeholderFallbacks).toHaveLength(1);
    expect(results[0].previews).toEqual([
      { key: "msg", source: "Left: {{count}}", translated: "Left: {{count}}" },
    ]);
    await expect(fs.access(path.join(tempDir, "es.json"))).rejects.toThrow();
  });
});

describe("lazy providerFactory", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-lazy-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("skips calling providerFactory when 0 keys need translating", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ common: { save: "Save" } }),
      "utf-8"
    );
    await fs.writeFile(
      path.join(tempDir, "es.json"),
      JSON.stringify({ common: { save: "Guardar", stale: "Viejo" } }),
      "utf-8"
    );

    const providerFactory = vi.fn(() => {
      throw new Error("should not be called");
    });

    const results = await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      providerFactory,
      batchSize: 40,
    });

    expect(providerFactory).not.toHaveBeenCalled();
    expect(results[0]).toMatchObject({
      locale: "es",
      translatedCount: 0,
      skippedCount: 1,
    });
  });

  it("calls providerFactory exactly once across multiple target locales and batches", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ a: "One", b: "Two", c: "Three" }),
      "utf-8"
    );

    const { provider } = createMockProvider();
    const providerFactory = vi.fn(() => provider);

    await translateLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es", "fr"],
      providerFactory,
      batchSize: 2,
    });

    expect(providerFactory).toHaveBeenCalledTimes(1);
  });
});