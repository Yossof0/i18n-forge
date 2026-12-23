#!/usr/bin/env node
import path from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import {
  DEFAULT_CONFIG_FILE,
  loadConfigFile,
  resolveConfig,
  type ResolvedConfig,
} from "./config.js";
import { extractStrings } from "./extractor/ast-extractor.js";
import { createProvider } from "./providers/index.js";
import { translateLocales } from "./translator/translator.js";
import { loadEnvFile } from "./utils/env.js";
import { readFlatJson, writeNestedJson } from "./utils/json.js";

const MAX_PREVIEW_LINES = 25;

interface CliRawOptions {
  config?: string;
  envFile?: string;
  include?: string[];
  localesDir?: string;
  source?: string;
  importFrom?: string;
  tImportFrom?: string;
  targets?: string[];
  provider?: string;
  model?: string;
  baseUrl?: string;
  batchSize?: string;
  force?: boolean;
  dryRun?: boolean;
}

const program = new Command();

program
  .name("i18n-forge")
  .description("AST hardcoded UI string extractor & LLM auto-translator")
  .version("1.0.0")
  .option("-c, --config <path>", `Path to config file (default: ${DEFAULT_CONFIG_FILE})`)
  .option("--env-file <path>", "Path to .env file (default: .env)");

program
  .command("extract")
  .description("Scan .ts/.tsx files, replace UI strings with t() calls, and build source JSON")
  .option("-i, --include <globs...>", "Source file globs (default: src/**/*.{ts,tsx})")
  .option("-o, --locales-dir <dir>", "Locales output directory (default: src/locales)")
  .option("-s, --source <locale>", "Source locale code (default: en)")
  .option("--import-from <pkg>", "i18n hook package (default: react-i18next)")
  .option("--t-import-from <pkg>", "Standalone t() package for .ts files (default: i18next)")
  .option("--dry-run", "Preview extractions without modifying files")
  .action(async (_opts, cmd: Command) => {
    const resolved = await prepareConfig(cmd.optsWithGlobals<CliRawOptions>());
    await runExtract(resolved);
  });

program
  .command("translate")
  .description("Translate missing keys from source JSON into target locales")
  .option("-t, --targets <locales...>", "Target locale codes (e.g. es fr ar)")
  .option("-o, --locales-dir <dir>", "Locales directory (default: src/locales)")
  .option("-s, --source <locale>", "Source locale code (default: en)")
  .option("-p, --provider <name>", "LLM provider: gemini | openai | ollama (default: gemini)")
  .option("-m, --model <model>", "Override default model for provider")
  .option("--base-url <url>", "Custom API base URL (OpenAI-compatible / Ollama)")
  .option("--batch-size <n>", "Keys per LLM call (default: 40)")
  .option("-f, --force", "Re-translate all keys, overwriting existing target translations")
  .option("--dry-run", "Run translations and preview output without writing files")
  .action(async (_opts, cmd: Command) => {
    const resolved = await prepareConfig(cmd.optsWithGlobals<CliRawOptions>());
    assertTargets(resolved);
    await runTranslate(resolved);
  });

program
  .command("run")
  .description("Extract strings AND auto-translate in one step")
  .option("-t, --targets <locales...>", "Target locale codes (e.g. es fr de)")
  .option("-i, --include <globs...>", "Source file globs (default: src/**/*.{ts,tsx})")
  .option("-o, --locales-dir <dir>", "Locales directory (default: src/locales)")
  .option("-s, --source <locale>", "Source locale code (default: en)")
  .option("-p, --provider <name>", "LLM provider: gemini | openai | ollama (default: gemini)")
  .option("-m, --model <model>", "Override default model for provider")
  .option("--base-url <url>", "Custom API base URL (OpenAI-compatible / Ollama)")
  .option("--batch-size <n>", "Keys per LLM call (default: 40)")
  .option("--import-from <pkg>", "i18n hook package (default: react-i18next)")
  .option("--t-import-from <pkg>", "Standalone t() package for .ts files (default: i18next)")
  .option("-f, --force", "Re-translate all keys, overwriting existing target translations")
  .option("--dry-run", "Preview without writing files")
  .action(async (_opts, cmd: Command) => {
    const resolved = await prepareConfig(cmd.optsWithGlobals<CliRawOptions>());
    assertTargets(resolved);
    await runExtract(resolved);
    await runTranslate(resolved);
  });

function parseBatchSize(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid --batch-size "${raw}". Must be a positive integer.`);
  }
  return parsed;
}

function formatRelative(filePath: string): string {
  const rel = path.relative(process.cwd(), filePath);
  return rel && !rel.startsWith("..") ? rel : filePath;
}

function assertTargets(resolved: ResolvedConfig): void {
  if (resolved.targets.length === 0) {
    throw new Error(
      `No target locales specified. Pass --targets <locales...> or set "targets" in ${DEFAULT_CONFIG_FILE}.`
    );
  }
}

async function prepareConfig(rawOpts: CliRawOptions): Promise<ResolvedConfig> {
  const envResult = await loadEnvFile(rawOpts.envFile);
  if (envResult.loaded && envResult.path) {
    console.log(
      pc.dim(
        `Loaded env: ${formatRelative(envResult.path)} (${envResult.loadedKeys.length} loaded, ${envResult.skippedKeys.length} kept from shell)`
      )
    );
  }

  const configResult = await loadConfigFile(rawOpts.config);
  if (configResult.path) {
    console.log(pc.dim(`Loaded config: ${formatRelative(configResult.path)}`));
  }
  if (configResult.unknownKeys.length > 0) {
    console.log(
      pc.yellow(
        `Warning: ignoring unknown config key(s): ${configResult.unknownKeys.join(", ")}`
      )
    );
  }

  return resolveConfig(configResult.data, {
    include: rawOpts.include,
    localesDir: rawOpts.localesDir,
    sourceLocale: rawOpts.source,
    i18nImportFrom: rawOpts.importFrom,
    i18nTImportFrom: rawOpts.tImportFrom,
    targets: rawOpts.targets,
    provider: rawOpts.provider,
    model: rawOpts.model,
    baseUrl: rawOpts.baseUrl,
    batchSize: parseBatchSize(rawOpts.batchSize),
    force: rawOpts.force,
    dryRun: rawOpts.dryRun,
  });
}

async function runExtract(resolved: ResolvedConfig): Promise<void> {
  const { localesDir, sourceLocale, include, dryRun } = resolved.extract;
  const sourceJsonPath = path.join(localesDir, `${sourceLocale}.json`);
  const existing = await readFlatJson(sourceJsonPath);

  console.log(pc.cyan(`Scanning files: ${include.join(", ")}`));
  const report = await extractStrings(resolved.extract, existing);

  if (report.extracted.length === 0) {
    console.log(pc.yellow("No new hardcoded UI strings found."));
    return;
  }

  for (const item of report.extracted) {
    console.log(
      `  ${pc.green("+")} ${pc.dim(item.kind)} ${pc.bold(item.key)} -> "${item.text}"`
    );
  }

  if (!dryRun) {
    await writeNestedJson(sourceJsonPath, report.dictionary);
    console.log();
    console.log(
      pc.green(
        `Extracted ${report.extracted.length} strings across ${report.modifiedFiles.length} file(s) -> ${sourceJsonPath}`
      )
    );
  } else {
    console.log();
    console.log(pc.yellow(`[dry-run] Would extract ${report.extracted.length} strings.`));
  }
}

async function runTranslate(resolved: ResolvedConfig): Promise<void> {
  const provider = createProvider({
    provider: resolved.provider,
    model: resolved.model,
    baseUrl: resolved.baseUrl,
  });
  const modeLabel = resolved.force ? " (force)" : "";
  console.log();
  console.log(
    pc.cyan(`Translating via ${provider.name}${modeLabel} -> [${resolved.targets.join(", ")}]`)
  );

  const results = await translateLocales({
    localesDir: resolved.extract.localesDir,
    sourceLocale: resolved.extract.sourceLocale,
    targetLocales: resolved.targets,
    provider,
    batchSize: resolved.batchSize,
    dryRun: resolved.extract.dryRun,
    force: resolved.force,
    onProgress: (locale, done, total) => {
      console.log(`  ${pc.blue(locale)}: ${done}/${total} keys`);
    },
  });

  for (const res of results) {
    if (resolved.extract.dryRun) {
      console.log(
        pc.yellow(
          `[dry-run] ${res.locale}: would translate ${res.translatedCount}, ${res.skippedCount} already up-to-date`
        )
      );
      if (res.previews.length > 0) {
        const shown = res.previews.slice(0, MAX_PREVIEW_LINES);
        for (const item of shown) {
          if (item.previous !== undefined && item.previous !== item.translated) {
            console.log(
              `    ${pc.dim(item.key)}: ${pc.dim(`"${item.previous}"`)} -> ${pc.cyan(`"${item.translated}"`)}`
            );
          } else {
            console.log(
              `    ${pc.dim(item.key)}: "${item.source}" -> ${pc.cyan(`"${item.translated}"`)}`
            );
          }
        }
        if (res.previews.length > MAX_PREVIEW_LINES) {
          console.log(
            pc.dim(`    ... and ${res.previews.length - MAX_PREVIEW_LINES} more`)
          );
        }
      }
    } else {
      console.log(
        pc.green(
          `✓ ${res.locale}: ${res.translatedCount} translated, ${res.skippedCount} already up-to-date`
        )
      );
    }
  }
}

program.parseAsync(process.argv).catch((err) => {
  console.error(pc.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});