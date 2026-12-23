import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_INIT_TARGETS, scaffoldConfig } from "../src/commands/init.js";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_CONFIG,
  DEFAULT_PROVIDER,
  loadConfigFile,
  resolveConfig,
} from "../src/config.js";
import { pruneLocales } from "../src/translator/prune.js";

describe("scaffoldConfig (init)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-init-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("scaffolds a valid default i18n-forge.config.json readable by loadConfigFile", async () => {
    const res = await scaffoldConfig({ cwd: tempDir });

    expect(res.written).toBe(true);
    expect(res.overwrote).toBe(false);
    expect(res.path).toBe(path.join(tempDir, "i18n-forge.config.json"));
    expect(res.content.endsWith("\n")).toBe(true);

    const loaded = await loadConfigFile(undefined, tempDir);
    expect(loaded.unknownKeys).toEqual([]);
    expect(loaded.data).toEqual({
      include: DEFAULT_CONFIG.include,
      localesDir: DEFAULT_CONFIG.localesDir,
      sourceLocale: DEFAULT_CONFIG.sourceLocale,
      targets: [...DEFAULT_INIT_TARGETS],
      provider: DEFAULT_PROVIDER,
      batchSize: DEFAULT_BATCH_SIZE,
      i18nImportFrom: DEFAULT_CONFIG.i18nImportFrom,
      i18nTImportFrom: DEFAULT_CONFIG.i18nTImportFrom,
    });
    expect("model" in loaded.data).toBe(false);
    expect("baseUrl" in loaded.data).toBe(false);
  });

  it("creates parent directories and applies custom options", async () => {
    const res = await scaffoldConfig({
      cwd: tempDir,
      configPath: "config/forge.json",
      include: ["app/**/*.tsx"],
      localesDir: "messages",
      sourceLocale: "en-US",
      targets: ["de", "ja"],
      provider: "ollama",
      model: "qwen2.5:7b",
      baseUrl: "http://localhost:11434",
      batchSize: 25,
      i18nImportFrom: "@/i18n",
      i18nTImportFrom: "@/i18n/core",
    });

    const loaded = await loadConfigFile(res.path, tempDir);
    expect(loaded.unknownKeys).toEqual([]);
    expect(loaded.data).toEqual({
      include: ["app/**/*.tsx"],
      localesDir: "messages",
      sourceLocale: "en-US",
      targets: ["de", "ja"],
      provider: "ollama",
      model: "qwen2.5:7b",
      baseUrl: "http://localhost:11434",
      batchSize: 25,
      i18nImportFrom: "@/i18n",
      i18nTImportFrom: "@/i18n/core",
    });
  });

  it("refuses to overwrite without force and overwrites with force", async () => {
    const first = await scaffoldConfig({ cwd: tempDir, targets: ["es"] });
    expect(first.overwrote).toBe(false);

    await expect(scaffoldConfig({ cwd: tempDir, targets: ["ar"] })).rejects.toThrow(
      "already exists"
    );

    const unchanged = await loadConfigFile(undefined, tempDir);
    expect(unchanged.data.targets).toEqual(["es"]);

    const second = await scaffoldConfig({
      cwd: tempDir,
      targets: ["ar"],
      force: true,
    });
    expect(second.overwrote).toBe(true);
    expect(second.written).toBe(true);

    const updated = await loadConfigFile(undefined, tempDir);
    expect(updated.data.targets).toEqual(["ar"]);
  });

  it("supports dryRun without writing and still guards existing files", async () => {
    const preview = await scaffoldConfig({
      cwd: tempDir,
      configPath: "nested/forge.json",
      dryRun: true,
    });

    expect(preview.written).toBe(false);
    expect(preview.overwrote).toBe(false);
    expect(JSON.parse(preview.content).provider).toBe("gemini");
    await expect(fs.access(preview.path)).rejects.toThrow();

    await scaffoldConfig({ cwd: tempDir });
    await expect(scaffoldConfig({ cwd: tempDir, dryRun: true })).rejects.toThrow(
      "already exists"
    );

    const overwritePreview = await scaffoldConfig({
      cwd: tempDir,
      targets: ["ja"],
      force: true,
      dryRun: true,
    });
    expect(overwritePreview.written).toBe(false);
    expect(overwritePreview.overwrote).toBe(true);

    const onDisk = await loadConfigFile(undefined, tempDir);
    expect(onDisk.data.targets).toEqual([...DEFAULT_INIT_TARGETS]);
  });

  it("rejects invalid provider and batchSize", async () => {
    await expect(
      scaffoldConfig({ cwd: tempDir, provider: "invalid-llm" })
    ).rejects.toThrow("Invalid provider");

    await expect(scaffoldConfig({ cwd: tempDir, batchSize: 0 })).rejects.toThrow(
      "batchSize"
    );

    await expect(scaffoldConfig({ cwd: tempDir, batchSize: 1.5 })).rejects.toThrow(
      "batchSize"
    );
  });

  it("resolves prune flag from config with CLI override precedence", () => {
    expect(resolveConfig({}, {}).prune).toBe(false);
    expect(resolveConfig({ prune: true }, {}).prune).toBe(true);
    expect(resolveConfig({ prune: false }, { prune: true }).prune).toBe(true);
    expect(resolveConfig({ prune: true }, { prune: false }).prune).toBe(false);
  });
});

describe("pruneLocales (--prune)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-prune-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("removes flat and nested stale keys, drops empty objects, and sorts entries", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify(
        {
          auth: { login: "Sign in" },
          common: { save: "Save" },
        },
        null,
        2
      ),
      "utf-8"
    );
    await fs.writeFile(
      path.join(tempDir, "es.json"),
      JSON.stringify(
        {
          auth: { login: "Iniciar sesión", old_hint: "Viejo" },
          common: { save: "Guardar" },
          legacy: { banner: "Obsoleto" },
          orphan: "Suelto",
        },
        null,
        2
      ),
      "utf-8"
    );

    const results = await pruneLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      locale: "es",
      existed: true,
      prunedCount: 3,
      keptCount: 2,
      pruned: [
        { key: "auth.old_hint", value: "Viejo" },
        { key: "legacy.banner", value: "Obsoleto" },
        { key: "orphan", value: "Suelto" },
      ],
    });

    const updated = JSON.parse(
      await fs.readFile(path.join(tempDir, "es.json"), "utf-8")
    );
    expect(updated).toEqual({
      auth: { login: "Iniciar sesión" },
      common: { save: "Guardar" },
    });
    expect("legacy" in updated).toBe(false);
  });

  it("previews stale keys in dryRun without modifying target files", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ app: { title: "Home" } }),
      "utf-8"
    );
    const originalEs = JSON.stringify(
      { app: { title: "Inicio", removed: "Adiós" } },
      null,
      2
    );
    const esPath = path.join(tempDir, "es.json");
    await fs.writeFile(esPath, originalEs, "utf-8");

    const results = await pruneLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
      dryRun: true,
    });

    expect(results[0].prunedCount).toBe(1);
    expect(results[0].pruned).toEqual([{ key: "app.removed", value: "Adiós" }]);
    expect(await fs.readFile(esPath, "utf-8")).toBe(originalEs);
  });

  it("skips missing targets, source locale, duplicates, and leaves clean files alone", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ hello: "Hello" }),
      "utf-8"
    );
    const frPath = path.join(tempDir, "fr.json");
    const frRaw = JSON.stringify({ hello: "Bonjour" });
    await fs.writeFile(frPath, frRaw, "utf-8");

    const results = await pruneLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["en", "fr", "fr", "de"],
    });

    expect(results.map((r) => r.locale)).toEqual(["fr", "de"]);
    expect(results[0]).toMatchObject({
      locale: "fr",
      existed: true,
      prunedCount: 0,
      keptCount: 1,
    });
    expect(await fs.readFile(frPath, "utf-8")).toBe(frRaw);

    expect(results[1]).toMatchObject({
      locale: "de",
      existed: false,
      prunedCount: 0,
      keptCount: 0,
    });
    await expect(fs.access(path.join(tempDir, "de.json"))).rejects.toThrow();
  });

  it("throws when source locale JSON is missing and handles empty source JSON", async () => {
    await expect(
      pruneLocales({
        localesDir: tempDir,
        sourceLocale: "en",
        targetLocales: ["es"],
      })
    ).rejects.toThrow("Source locale file not found");

    await fs.writeFile(path.join(tempDir, "en.json"), "{}", "utf-8");
    const esPath = path.join(tempDir, "es.json");
    await fs.writeFile(esPath, JSON.stringify({ stale: "Viejo" }), "utf-8");

    const results = await pruneLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
    });

    expect(results[0].prunedCount).toBe(1);
    expect(JSON.parse(await fs.readFile(esPath, "utf-8"))).toEqual({});
  });

  it("uses own-property checks so prototype names like toString are pruned", async () => {
    await fs.writeFile(
      path.join(tempDir, "en.json"),
      JSON.stringify({ ok: "OK" }),
      "utf-8"
    );
    const esPath = path.join(tempDir, "es.json");
    await fs.writeFile(
      esPath,
      '{"toString":"nope","constructor":"nope","ok":"Bien"}',
      "utf-8"
    );

    const results = await pruneLocales({
      localesDir: tempDir,
      sourceLocale: "en",
      targetLocales: ["es"],
    });

    expect(results[0].pruned.map((p) => p.key)).toEqual(["constructor", "toString"]);
    const updated = JSON.parse(await fs.readFile(esPath, "utf-8"));
    expect(updated).toEqual({ ok: "Bien" });
  });
});