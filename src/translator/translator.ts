import fs from "node:fs/promises";
import path from "node:path";
import type { TranslationProvider } from "../providers/types.js";
import {
  flattenObject,
  readFlatJson,
  writeNestedJson,
  type FlatDict,
} from "../utils/json.js";

export interface TranslateOptions {
  localesDir: string;
  sourceLocale: string;
  targetLocales: string[];
  provider: TranslationProvider;
  batchSize?: number;
  dryRun?: boolean;
  force?: boolean;
  onProgress?: (locale: string, done: number, total: number) => void;
}

export interface TranslationPreview {
  key: string;
  source: string;
  translated: string;
  previous?: string;
}

export interface LocaleTranslationResult {
  locale: string;
  translatedCount: number;
  skippedCount: number;
  previews: TranslationPreview[];
}

function chunkKeys(entries: [string, string][], size: number): FlatDict[] {
  const chunks: FlatDict[] = [];
  for (let i = 0; i < entries.length; i += size) {
    chunks.push(Object.fromEntries(entries.slice(i, i + size)));
  }
  return chunks;
}

async function loadSourceDict(sourcePath: string): Promise<FlatDict> {
  let raw: string;
  try {
    raw = await fs.readFile(sourcePath, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      throw new Error(
        `Source locale file not found: ${sourcePath}. Run "extract" first or check --locales-dir / --source.`
      );
    }
    throw new Error(
      `Failed to read source locale file ${sourcePath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in source locale file ${sourcePath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Source locale file ${sourcePath} must contain a JSON object.`);
  }

  const dict = flattenObject(parsed as Record<string, unknown>);
  if (Object.keys(dict).length === 0) {
    throw new Error(
      `Source locale file ${sourcePath} contains no translatable string keys.`
    );
  }

  return dict;
}

export async function translateLocales(
  opts: TranslateOptions
): Promise<LocaleTranslationResult[]> {
  const batchSize = opts.batchSize ?? 40;
  const sourcePath = path.join(opts.localesDir, `${opts.sourceLocale}.json`);
  const sourceDict = await loadSourceDict(sourcePath);
  const sourceEntries = Object.entries(sourceDict);
  const results: LocaleTranslationResult[] = [];

  for (const locale of opts.targetLocales) {
    if (locale === opts.sourceLocale) continue;

    const targetPath = path.join(opts.localesDir, `${locale}.json`);
    const existingTarget = await readFlatJson(targetPath);

    // Diff unless --force is set to re-translate all source keys
    const entriesToTranslate = opts.force
      ? sourceEntries
      : sourceEntries.filter(([key]) => !(key in existingTarget));

    if (entriesToTranslate.length === 0) {
      results.push({
        locale,
        translatedCount: 0,
        skippedCount: sourceEntries.length,
        previews: [],
      });
      continue;
    }

    const merged: FlatDict = { ...existingTarget };
    const batches = chunkKeys(entriesToTranslate, batchSize);
    const previews: TranslationPreview[] = [];
    let completed = 0;

    for (const batch of batches) {
      const translated = await opts.provider.translateBatch({
        sourceLocale: opts.sourceLocale,
        targetLocale: locale,
        entries: batch,
      });

      // Only accept requested keys; preserve existing translation or source if model dropped a key
      for (const [key, sourceVal] of Object.entries(batch)) {
        const value =
          typeof translated[key] === "string"
            ? translated[key]
            : (existingTarget[key] ?? sourceVal);

        merged[key] = value;

        if (opts.dryRun) {
          previews.push({
            key,
            source: sourceVal,
            translated: value,
            ...(key in existingTarget ? { previous: existingTarget[key] } : {}),
          });
        }
      }

      completed += Object.keys(batch).length;
      opts.onProgress?.(locale, completed, entriesToTranslate.length);
    }

    if (!opts.dryRun) {
      await writeNestedJson(targetPath, merged);
    }

    results.push({
      locale,
      translatedCount: entriesToTranslate.length,
      skippedCount: sourceEntries.length - entriesToTranslate.length,
      previews,
    });
  }

  return results;
}