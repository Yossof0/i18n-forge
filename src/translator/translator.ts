import path from 'node:path';
import type { TranslationProvider } from '../providers/types.js';
import { readFlatJson, writeNestedJson, type FlatDict } from '../utils/json.js';

export interface TranslateOptions {
  localesDir: string;
  sourceLocale: string;
  targetLocales: string[];
  provider: TranslationProvider;
  batchSize?: number;
  dryRun?: boolean;
  onProgress?: (locale: string, done: number, total: number) => void;
}

export interface LocaleTranslationResult {
  locale: string;
  translatedCount: number;
  skippedCount: number;
}

function chunkKeys(entries: [string, string][], size: number): FlatDict[] {
  const chunks: FlatDict[] = [];
  for (let i = 0; i < entries.length; i += size) {
    chunks.push(Object.fromEntries(entries.slice(i, i + size)));
  }
  return chunks;
}

export async function translateLocales(
  opts: TranslateOptions
): Promise<LocaleTranslationResult[]> {
  const batchSize = opts.batchSize ?? 40;
  const sourcePath = path.join(opts.localesDir, `${opts.sourceLocale}.json`);
  const sourceDict = await readFlatJson(sourcePath);
  const results: LocaleTranslationResult[] = [];

  for (const locale of opts.targetLocales) {
    if (locale === opts.sourceLocale) continue;

    const targetPath = path.join(opts.localesDir, `${locale}.json`);
    const existingTarget = await readFlatJson(targetPath);

    // Diff: only translate keys missing in the target locale
    const missingEntries = Object.entries(sourceDict).filter(
      ([key]) => !(key in existingTarget)
    );

    if (missingEntries.length === 0) {
      results.push({
        locale,
        translatedCount: 0,
        skippedCount: Object.keys(sourceDict).length,
      });
      continue;
    }

    const merged: FlatDict = { ...existingTarget };
    const batches = chunkKeys(missingEntries, batchSize);
    let completed = 0;

    for (const batch of batches) {
      const translated = await opts.provider.translateBatch({
        sourceLocale: opts.sourceLocale,
        targetLocale: locale,
        entries: batch,
      });

      // Only accept keys that were requested; fall back to source if model dropped a key
      for (const [key, sourceVal] of Object.entries(batch)) {
        merged[key] = typeof translated[key] === 'string' ? translated[key] : sourceVal;
      }

      completed += Object.keys(batch).length;
      opts.onProgress?.(locale, completed, missingEntries.length);
    }

    if (!opts.dryRun) {
      await writeNestedJson(targetPath, merged);
    }

    results.push({
      locale,
      translatedCount: missingEntries.length,
      skippedCount: Object.keys(sourceDict).length - missingEntries.length,
    });
  }

  return results;
}