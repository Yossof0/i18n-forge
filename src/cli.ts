#!/usr/bin/env node
import path from 'node:path';
import { Command } from 'commander';
import pc from 'picocolors';
import { DEFAULT_CONFIG, type ProviderName } from './config.js';
import { extractStrings } from './extractor/ast-extractor.js';
import { createProvider } from './providers/index.js';
import { translateLocales } from './translator/translator.js';
import { readFlatJson, writeNestedJson } from './utils/json.js';

const program = new Command();

program
  .name('i18n-forge')
  .description('AST hardcoded UI string extractor & LLM auto-translator')
  .version('1.0.0');

program
  .command('extract')
  .description('Scan .ts/.tsx files, replace UI strings with t() calls, and build source JSON')
  .option('-i, --include <globs...>', 'Source file globs', DEFAULT_CONFIG.include)
  .option('-o, --locales-dir <dir>', 'Locales output directory', DEFAULT_CONFIG.localesDir)
  .option('-s, --source <locale>', 'Source locale code', DEFAULT_CONFIG.sourceLocale)
  .option('--import-from <pkg>', 'i18n hook package', DEFAULT_CONFIG.i18nImportFrom)
  .option('--dry-run', 'Preview extractions without modifying files', false)
  .action(async (opts) => {
    await runExtract(opts);
  });

program
  .command('translate')
  .description('Translate missing keys from source JSON into target locales')
  .requiredOption('-t, --targets <locales...>', 'Target locale codes (e.g. es fr ar)')
  .option('-o, --locales-dir <dir>', 'Locales directory', DEFAULT_CONFIG.localesDir)
  .option('-s, --source <locale>', 'Source locale code', DEFAULT_CONFIG.sourceLocale)
  .option('-p, --provider <name>', 'LLM provider: gemini | openai | ollama', 'gemini')
  .option('-m, --model <model>', 'Override default model for provider')
  .option('--batch-size <n>', 'Keys per LLM call', '40')
  .option('--dry-run', 'Run translations without writing files', false)
  .action(async (opts) => {
    await runTranslate(opts);
  });

program
  .command('run')
  .description('Extract strings AND auto-translate in one step')
  .requiredOption('-t, --targets <locales...>', 'Target locale codes (e.g. es fr de)')
  .option('-i, --include <globs...>', 'Source file globs', DEFAULT_CONFIG.include)
  .option('-o, --locales-dir <dir>', 'Locales directory', DEFAULT_CONFIG.localesDir)
  .option('-s, --source <locale>', 'Source locale code', DEFAULT_CONFIG.sourceLocale)
  .option('-p, --provider <name>', 'LLM provider: gemini | openai | ollama', 'gemini')
  .option('-m, --model <model>', 'Override default model for provider')
  .option('--import-from <pkg>', 'i18n hook package', DEFAULT_CONFIG.i18nImportFrom)
  .option('--dry-run', 'Preview without writing files', false)
  .action(async (opts) => {
    await runExtract(opts);
    await runTranslate({ ...opts, batchSize: '40' });
  });

async function runExtract(opts: {
  include: string[];
  localesDir: string;
  source: string;
  importFrom: string;
  dryRun: boolean;
}) {
  const sourceJsonPath = path.join(opts.localesDir, `${opts.source}.json`);
  const existing = await readFlatJson(sourceJsonPath);

  console.log(pc.cyan(`Scanning files: ${opts.include.join(', ')}`));
  const report = await extractStrings(
    {
      ...DEFAULT_CONFIG,
      include: opts.include,
      localesDir: opts.localesDir,
      sourceLocale: opts.source,
      i18nImportFrom: opts.importFrom,
      dryRun: opts.dryRun,
    },
    existing
  );

  if (report.extracted.length === 0) {
    console.log(pc.yellow('No new hardcoded UI strings found.'));
    return;
  }

  for (const item of report.extracted) {
    console.log(
      `  ${pc.green('+')} ${pc.dim(item.kind)} ${pc.bold(item.key)} -> "${item.text}"`
    );
  }

  if (!opts.dryRun) {
    await writeNestedJson(sourceJsonPath, report.dictionary);
    console.log(
      pc.green(
        `\nExtracted ${report.extracted.length} strings across ${report.modifiedFiles.length} file(s) -> ${sourceJsonPath}`
      )
    );
  } else {
    console.log(pc.yellow(`\n[dry-run] Would extract ${report.extracted.length} strings.`));
  }
}

async function runTranslate(opts: {
  targets: string[];
  localesDir: string;
  source: string;
  provider: ProviderName;
  model?: string;
  batchSize: string;
  dryRun: boolean;
}) {
  const provider = createProvider({ provider: opts.provider, model: opts.model });
  console.log(pc.cyan(`\nTranslating via ${provider.name} -> [${opts.targets.join(', ')}]`));

  const results = await translateLocales({
    localesDir: opts.localesDir,
    sourceLocale: opts.source,
    targetLocales: opts.targets,
    provider,
    batchSize: Number(opts.batchSize) || 40,
    dryRun: opts.dryRun,
    onProgress: (locale, done, total) => {
      console.log(`  ${pc.blue(locale)}: ${done}/${total} keys`);
    },
  });

  for (const res of results) {
    console.log(
      pc.green(
        `✓ ${res.locale}: ${res.translatedCount} translated, ${res.skippedCount} already up-to-date`
      )
    );
  }
}

program.parseAsync(process.argv).catch((err) => {
  console.error(pc.red(`Error: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});