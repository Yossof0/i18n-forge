#!/usr/bin/env node
import path from "node:path";
import { Command } from "commander";
import pc from "picocolors";
import { runDoctor } from "./commands/doctor.js";
import { DEFAULT_INIT_TARGETS, scaffoldConfig } from "./commands/init.js";
import {
  DEFAULT_CONFIG_FILE,
  loadConfigFile,
  resolveConfig,
  type ResolvedConfig,
} from "./config.js";
import { extractStrings } from "./extractor/ast-extractor.js";
import { createProvider } from "./providers/index.js";
import { pruneLocales } from "./translator/prune.js";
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
  target?: string;
  provider?: string;
  model?: string;
  baseUrl?: string;
  batchSize?: string;
  force?: boolean;
  prune?: boolean;
  skipTranslate?: boolean;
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
  .command("init")
  .description(`Scaffold a ${DEFAULT_CONFIG_FILE} configuration file`)
  .option("-i, --include <globs...>", "Source file globs (default: src/**/*.{ts,tsx})")
  .option("-o, --locales-dir <dir>", "Locales directory (default: src/locales)")
  .option("-s, --source <locale>", "Source locale code (default: en)")
  .option(
    "-t, --targets <locales...>",
    `Target locale codes (default: ${DEFAULT_INIT_TARGETS.join(" ")})`
  )
  .option("-p, --provider <name>", "LLM provider: gemini | openai | ollama (default: gemini)")
  .option("-m, --model <model>", "Default model override for provider")
  .option("--base-url <url>", "Custom API base URL (OpenAI-compatible / Ollama)")
  .option("--batch-size <n>", "Keys per LLM call (default: 40)")
  .option("--import-from <pkg>", "i18n hook package (default: react-i18next)")
  .option("--t-import-from <pkg>", "Standalone t() package for .ts files (default: i18next)")
  .option("-f, --force", "Overwrite an existing config file")
  .option("--dry-run", "Preview generated config without writing file")
  .action(async (_opts, cmd: Command) => {
    await runInit(cmd.optsWithGlobals<CliRawOptions>());
  });

program
  .command("doctor")
  .description("Check active provider config, API key/connectivity, model availability, and a 1-key translation")
  .option("-p, --provider <name>", "LLM provider: gemini | openai | ollama")
  .option("-m, --model <model>", "Model to verify for the provider")
  .option("--base-url <url>", "Custom API base URL (OpenAI-compatible / Ollama)")
  .option("-s, --source <locale>", "Source locale code for the smoke translation")
  .option("--target <locale>", "Target locale code for the 1-key smoke translation (default: first config target or es)")
  .option("--skip-translate", "Skip the live 1-key translation check")
  .action(async (_opts, cmd: Command) => {
    const rawOpts = cmd.optsWithGlobals<CliRawOptions>();
    const resolved = await prepareConfig(rawOpts);
    await runDoctorCli(resolved, {
      targetLocale: rawOpts.target,
      skipTranslate: rawOpts.skipTranslate,
    });
  });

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
  .option("--prune", "Remove stale keys from target locales missing from source JSON")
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
  .option("--prune", "Remove stale keys from target locales missing from source JSON")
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
    prune: rawOpts.prune,
    dryRun: rawOpts.dryRun,
  });
}

async function runInit(rawOpts: CliRawOptions): Promise<void> {
  const result = await scaffoldConfig({
    configPath: rawOpts.config,
    include: rawOpts.include,
    localesDir: rawOpts.localesDir,
    sourceLocale: rawOpts.source,
    targets: rawOpts.targets,
    provider: rawOpts.provider,
    model: rawOpts.model,
    baseUrl: rawOpts.baseUrl,
    batchSize: parseBatchSize(rawOpts.batchSize),
    i18nImportFrom: rawOpts.importFrom,
    i18nTImportFrom: rawOpts.tImportFrom,
    force: rawOpts.force,
    dryRun: rawOpts.dryRun,
  });

  const relPath = formatRelative(result.path);

  if (rawOpts.dryRun) {
    const verb = result.overwrote ? "Would overwrite" : "Would create";
    console.log(pc.yellow(`[dry-run] ${verb} ${relPath}:`));
    console.log(result.content.trimEnd());
    return;
  }

  const verb = result.overwrote ? "Overwrote" : "Created";
  console.log(pc.green(`✓ ${verb} ${relPath}`));
  console.log();
  console.log(pc.dim("Next steps:"));
  if (result.config.provider === "gemini") {
    console.log(pc.dim("  1. Add GEMINI_API_KEY=... to .env (or export it in your shell)"));
  } else if (result.config.provider === "openai") {
    console.log(pc.dim("  1. Add OPENAI_API_KEY=... to .env (or export it in your shell)"));
  } else {
    console.log(pc.dim("  1. Make sure Ollama is running locally (no API key required)"));
  }
  console.log(pc.dim("  2. Run: i18n-forge doctor"));
  console.log(pc.dim("  3. Run: i18n-forge run --dry-run"));
}

async function runDoctorCli(
  resolved: ResolvedConfig,
  opts: { targetLocale?: string; skipTranslate?: boolean }
): Promise<void> {
  const targetLocale = opts.targetLocale ?? resolved.targets[0] ?? "es";
  console.log();
  console.log(
    pc.cyan(
      `Running doctor for provider "${resolved.provider}"${resolved.model ? ` (model: ${resolved.model})` : ""}`
    )
  );

  const report = await runDoctor({
    provider: resolved.provider,
    model: resolved.model,
    baseUrl: resolved.baseUrl,
    sourceLocale: resolved.extract.sourceLocale,
    targetLocale,
    skipTranslate: opts.skipTranslate,
  });

  for (const check of report.checks) {
    const badge =
      check.status === "pass"
        ? pc.green("✓")
        : check.status === "warn"
          ? pc.yellow("!")
          : check.status === "skip"
            ? pc.dim("–")
            : pc.red("✗");
    console.log(`  ${badge} ${pc.bold(check.name)}: ${check.detail}`);
  }

  console.log();
  if (report.ok) {
    console.log(pc.green("All required checks passed."));
  } else {
    throw new Error("Doctor found one or more failing checks.");
  }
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
  let providerInitialized = false;
  const providerFactory = () => {
    providerInitialized = true;
    return createProvider({
      provider: resolved.provider,
      model: resolved.model,
      baseUrl: resolved.baseUrl,
    });
  };

  const modeLabel = resolved.force ? " (force)" : "";
  console.log();
  console.log(
    pc.cyan(
      `Translating via ${resolved.provider}${modeLabel} -> [${resolved.targets.join(", ")}]`
    )
  );

  const results = await translateLocales({
    localesDir: resolved.extract.localesDir,
    sourceLocale: resolved.extract.sourceLocale,
    targetLocales: resolved.targets,
    providerFactory,
    batchSize: resolved.batchSize,
    dryRun: resolved.extract.dryRun,
    force: resolved.force,
    onProgress: (locale, done, total) => {
      console.log(`  ${pc.blue(locale)}: ${done}/${total} keys`);
    },
  });

  if (!providerInitialized) {
    console.log(
      pc.dim("  (0 keys needed translation — skipped provider initialization)")
    );
  }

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

    if (res.placeholderFallbacks.length > 0) {
      const shownWarnings = res.placeholderFallbacks.slice(0, MAX_PREVIEW_LINES);
      console.log(
        pc.yellow(
          `  ! ${res.locale}: ${res.placeholderFallbacks.length} translation(s) failed placeholder validation (kept fallback text):`
        )
      );
      for (const warn of shownWarnings) {
        const expected =
          warn.expected.length > 0 ? warn.expected.join(", ") : "none";
        const received =
          warn.received.length > 0 ? warn.received.join(", ") : "none";
        console.log(
          `    ${pc.yellow("!")} ${pc.dim(warn.key)}: expected [${expected}], got [${received}] -> kept "${warn.fallback}" (model returned "${warn.translated}")`
        );
      }
      if (res.placeholderFallbacks.length > MAX_PREVIEW_LINES) {
        console.log(
          pc.dim(
            `    ... and ${res.placeholderFallbacks.length - MAX_PREVIEW_LINES} more`
          )
        );
      }
    }
  }

  if (resolved.prune) {
    const pruneResults = await pruneLocales({
      localesDir: resolved.extract.localesDir,
      sourceLocale: resolved.extract.sourceLocale,
      targetLocales: resolved.targets,
      dryRun: resolved.extract.dryRun,
    });

    for (const res of pruneResults) {
      if (!res.existed) continue;
      if (res.prunedCount === 0) {
        console.log(pc.dim(`  ${res.locale}: no stale keys to prune`));
        continue;
      }

      if (resolved.extract.dryRun) {
        console.log(
          pc.yellow(
            `[dry-run] ${res.locale}: would prune ${res.prunedCount} stale key(s)`
          )
        );
      } else {
        console.log(
          pc.green(`✓ ${res.locale}: pruned ${res.prunedCount} stale key(s)`)
        );
      }

      const shown = res.pruned.slice(0, MAX_PREVIEW_LINES);
      for (const item of shown) {
        console.log(`    ${pc.red("-")} ${pc.dim(item.key)}: "${item.value}"`);
      }
      if (res.pruned.length > MAX_PREVIEW_LINES) {
        console.log(
          pc.dim(`    ... and ${res.pruned.length - MAX_PREVIEW_LINES} more`)
        );
      }
    }
  }
}

program.parseAsync(process.argv).catch((err) => {
  console.error(pc.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});