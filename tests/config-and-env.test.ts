import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_CONFIG,
  DEFAULT_PROVIDER,
  loadConfigFile,
  resolveConfig,
} from "../src/config.js";
import { loadEnvFile, parseEnvContent } from "../src/utils/env.js";

const TEST_ENV_KEYS = [
  "I18N_FORGE_TEST_KEY",
  "I18N_FORGE_TEST_QUOTED",
  "I18N_FORGE_TEST_SINGLE",
  "I18N_FORGE_TEST_EXISTING",
  "I18N_FORGE_TEST_EQUALS",
];

describe("parseEnvContent & loadEnvFile", () => {
  let tempDir: string;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-env-"));
    savedEnv = {};
    for (const key of TEST_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(async () => {
    for (const key of TEST_ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("parses comments, export prefixes, quotes, escapes, and inline comments", () => {
    const parsed = parseEnvContent(
      [
        "# Full line comment",
        "",
        "export I18N_FORGE_TEST_KEY=abc123 # trailing comment",
        'I18N_FORGE_TEST_QUOTED="line1\\nline2 # not a comment \\"ok\\"" # comment',
        "I18N_FORGE_TEST_SINGLE='literal\\n#hash'",
        "I18N_FORGE_TEST_EQUALS=https://example.com?a=1&b=2",
        "INVALID-KEY=ignored",
      ].join("\n")
    );
    

    expect(parsed).toEqual({
      I18N_FORGE_TEST_KEY: "abc123",
      I18N_FORGE_TEST_QUOTED: 'line1\nline2 # not a comment "ok"',
      I18N_FORGE_TEST_SINGLE: "literal\\n#hash",
      I18N_FORGE_TEST_EQUALS: "https://example.com?a=1&b=2",
    });
  });

  it("loads .env without overwriting existing shell variables", async () => {
    process.env.I18N_FORGE_TEST_EXISTING = "from-shell";
    await fs.writeFile(
      path.join(tempDir, ".env"),
      [
        "I18N_FORGE_TEST_EXISTING=from-file",
        "I18N_FORGE_TEST_KEY=from-dotenv",
      ].join("\n"),
      "utf-8"
    );

    const res = await loadEnvFile(undefined, tempDir);

    expect(res.loaded).toBe(true);
    expect(res.loadedKeys).toEqual(["I18N_FORGE_TEST_KEY"]);
    expect(res.skippedKeys).toEqual(["I18N_FORGE_TEST_EXISTING"]);
    expect(process.env.I18N_FORGE_TEST_EXISTING).toBe("from-shell");
    expect(process.env.I18N_FORGE_TEST_KEY).toBe("from-dotenv");
  });

  it("skips missing default .env silently and throws on missing explicit --env-file", async () => {
    const missingDefault = await loadEnvFile(undefined, tempDir);
    expect(missingDefault.loaded).toBe(false);

    await expect(loadEnvFile("custom.env", tempDir)).rejects.toThrow("Env file not found");
  });

  it("skips blank, whitespace-only, and empty quoted KEY= lines", async () => {
    await fs.writeFile(
      path.join(tempDir, ".env"),
      [
        "GEMINI_API_KEY=",
        "OPENAI_API_KEY=   ",
        'EMPTY_DOUBLE=""',
        "EMPTY_SINGLE=''",
        "REAL_KEY=abc123",
      ].join("\n"),
      "utf-8"
    );

    const saved = {
      REAL_KEY: process.env.REAL_KEY,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
      EMPTY_DOUBLE: process.env.EMPTY_DOUBLE,
      EMPTY_SINGLE: process.env.EMPTY_SINGLE,
    };
    for (const key of Object.keys(saved)) delete process.env[key];

    try {
      const result = await loadEnvFile(undefined, tempDir);
      expect(result.loaded).toBe(true);
      expect(result.loadedKeys).toEqual(["REAL_KEY"]);
      expect(result.skippedKeys).toEqual([]);
      expect(process.env.REAL_KEY).toBe("abc123");
      expect(process.env.GEMINI_API_KEY).toBeUndefined();
      expect(process.env.OPENAI_API_KEY).toBeUndefined();
      expect(process.env.EMPTY_DOUBLE).toBeUndefined();
      expect(process.env.EMPTY_SINGLE).toBeUndefined();
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe("loadConfigFile & resolveConfig", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-cfg-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("returns empty config when default i18n-forge.config.json is absent", async () => {
    const loaded = await loadConfigFile(undefined, tempDir);
    expect(loaded).toEqual({ data: {}, unknownKeys: [] });

    const resolved = resolveConfig(loaded.data, {});
    expect(resolved.extract).toEqual(DEFAULT_CONFIG);
    expect(resolved.provider).toBe(DEFAULT_PROVIDER);
    expect(resolved.batchSize).toBe(DEFAULT_BATCH_SIZE);
    expect(resolved.targets).toEqual([]);
    expect(resolved.force).toBe(false);
  });

  it("loads valid config, ignores $schema, and reports unknown keys", async () => {
    await fs.writeFile(
      path.join(tempDir, "i18n-forge.config.json"),
      JSON.stringify({
        $schema: "https://example.com/schema.json",
        include: ["app/**/*.tsx"],
        localesDir: "messages",
        sourceLocale: "en-US",
        targets: ["es", "ja"],
        provider: "ollama",
        model: "qwen2.5:7b",
        baseUrl: "http://localhost:11434",
        batchSize: 20,
        force: true,
        uiCallFunctions: ["notify"],
        typoKey: true,
      }),
      "utf-8"
    );

    const loaded = await loadConfigFile(undefined, tempDir);
    expect(loaded.unknownKeys).toEqual(["typoKey"]);
    expect(loaded.data.provider).toBe("ollama");
    expect(loaded.data.batchSize).toBe(20);
    expect(loaded.data.uiCallFunctions).toEqual(["notify"]);
  });

  it("lets CLI overrides beat config file values", () => {
    const fileConfig = {
      include: ["app/**/*.tsx"],
      localesDir: "messages",
      sourceLocale: "en-US",
      targets: ["es", "fr"],
      provider: "ollama" as const,
      model: "llama3.1",
      baseUrl: "http://localhost:11434",
      batchSize: 20,
      force: true,
      dryRun: false,
      uiAttributes: ["title"],
    };

    const resolved = resolveConfig(fileConfig, {
      targets: ["de"],
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      batchSize: 10,
      dryRun: true,
    });

    expect(resolved.extract.include).toEqual(["app/**/*.tsx"]);
    expect(resolved.extract.localesDir).toBe("messages");
    expect(resolved.extract.uiAttributes).toEqual(["title"]);
    expect(resolved.extract.dryRun).toBe(true);
    expect(resolved.targets).toEqual(["de"]);
    expect(resolved.provider).toBe("gemini");
    expect(resolved.model).toBe("gemini-3.5-flash-lite");
    expect(resolved.baseUrl).toBe("http://localhost:11434");
    expect(resolved.batchSize).toBe(10);
    expect(resolved.force).toBe(true);
  });

  it("fails loudly on missing explicit config, bad JSON, or invalid fields", async () => {
    await expect(loadConfigFile("missing.json", tempDir)).rejects.toThrow(
      "Config file not found"
    );

    const badJsonPath = path.join(tempDir, "bad.json");
    await fs.writeFile(badJsonPath, "{ broken", "utf-8");
    await expect(loadConfigFile(badJsonPath, tempDir)).rejects.toThrow("Invalid JSON");

    const badProviderPath = path.join(tempDir, "bad-provider.json");
    await fs.writeFile(badProviderPath, JSON.stringify({ provider: "unknown" }), "utf-8");
    await expect(loadConfigFile(badProviderPath, tempDir)).rejects.toThrow("Invalid provider");

    const badBatchPath = path.join(tempDir, "bad-batch.json");
    await fs.writeFile(badBatchPath, JSON.stringify({ batchSize: 0 }), "utf-8");
    await expect(loadConfigFile(badBatchPath, tempDir)).rejects.toThrow("batchSize");

    expect(() => resolveConfig({}, { provider: "nope" })).toThrow("CLI --provider");
  });
});
