import fs from "node:fs/promises";
import path from "node:path";
import type { TranslationProvider } from "../providers/types.js";
import { readFlatJson, writeNestedJson } from "../utils/json.js";

const PLACEHOLDER_REGEX = /\{\{[^{}]+\}\}/g;

export interface PlaceholderValidationResult {
  valid: boolean;
  expected: string[];
  received: string[];
}

export interface PlaceholderMismatch {
  key: string;
  source: string;
  translated: string;
  fallback: string;
  expected: string[];
  received: string[];
}

export interface TranslationPreview {
  key: string;
  source: string;
  previous?: string;
  translated: string;
}

export interface LocaleTranslationResult {
  locale: string;
  translatedCount: number;
  skippedCount: number;
  previews: TranslationPreview[];
  placeholderFallbacks: PlaceholderMismatch[];
}

export interface TranslateOptions {
  localesDir: string;
  sourceLocale: string;
  targetLocales: string[];
  provider?: TranslationProvider;
  providerFactory?: () => TranslationProvider;
  batchSize: number;
  dryRun?: boolean;
  force?: boolean;
  onProgress?: (locale: string, done: number, total: number) => void;
}

export function extractPlaceholders(text: string): string[] {
  const matches = text.match(PLACEHOLDER_REGEX);
  return matches ? [...matches].sort() : [];
}

export function validatePlaceholders(
  source: string,
  translated: string
): PlaceholderValidationResult {
  const expected = extractPlaceholders(source);
  const received = extractPlaceholders(translated);
  const valid =
    expected.length === received.length &&
    expected.every((token, index) => token === received[index]);

  return { valid, expected, received };
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function translateLocales(
  options: TranslateOptions
): Promise<LocaleTranslationResult[]> {
  const {
    localesDir,
    sourceLocale,
    targetLocales,
    provider: providedInstance,
    providerFactory,
    batchSize,
    dryRun = false,
    force = false,
    onProgress,
  } = options;

  const sourcePath = path.join(localesDir, `${sourceLocale}.json`);
  if (!(await fileExists(sourcePath))) {
    throw new Error(`Source locale file not found: ${sourcePath}`);
  }

  const sourceDict = await readFlatJson(sourcePath);
  const sourceKeys = Object.keys(sourceDict);
  const chunkSize = Math.max(1, batchSize);

  let activeProvider = providedInstance;
  const resolveProvider = (): TranslationProvider => {
    if (!activeProvider) {
      if (!providerFactory) {
        throw new Error("No translation provider configured.");
      }
      activeProvider = providerFactory();
    }
    return activeProvider;
  };

  const results: LocaleTranslationResult[] = [];

  for (const locale of targetLocales) {
    const targetPath = path.join(localesDir, `${locale}.json`);
    const targetDict = (await fileExists(targetPath))
      ? await readFlatJson(targetPath)
      : {};

    const pendingKeys = force
      ? sourceKeys
      : sourceKeys.filter(
          (key) => !Object.prototype.hasOwnProperty.call(targetDict, key)
        );
    const skippedCount = sourceKeys.length - pendingKeys.length;

    const updatedDict: Record<string, string> = { ...targetDict };
    const previews: TranslationPreview[] = [];
    const placeholderFallbacks: PlaceholderMismatch[] = [];
    let translatedCount = 0;

    if (pendingKeys.length > 0) {
      const provider = resolveProvider();
      let done = 0;

      for (let i = 0; i < pendingKeys.length; i += chunkSize) {
        const chunkKeys = pendingKeys.slice(i, i + chunkSize);
        const batch: Record<string, string> = {};
        for (const key of chunkKeys) {
          batch[key] = sourceDict[key];
        }

        const batchResult = await provider.translateBatch({
          entries: batch,
          sourceLocale,
          targetLocale: locale,
        });

        for (const key of chunkKeys) {
          const sourceText = sourceDict[key];
          const hasPrevious = Object.prototype.hasOwnProperty.call(
            targetDict,
            key
          );
          const previous = hasPrevious ? targetDict[key] : undefined;
          const candidate = batchResult[key];
          let finalValue: string;

          if (typeof candidate !== "string" || candidate.trim().length === 0) {
            finalValue = previous ?? sourceText;
          } else {
            const check = validatePlaceholders(sourceText, candidate);
            if (check.valid) {
              finalValue = candidate;
              translatedCount += 1;
            } else {
              finalValue = previous ?? sourceText;
              placeholderFallbacks.push({
                key,
                source: sourceText,
                translated: candidate,
                fallback: finalValue,
                expected: check.expected,
                received: check.received,
              });
            }
          }

          updatedDict[key] = finalValue;

          if (dryRun) {
            const preview: TranslationPreview = {
              key,
              source: sourceText,
              translated: finalValue,
            };
            if (previous !== undefined) {
              preview.previous = previous;
            }
            previews.push(preview);
          }
        }

        done += chunkKeys.length;
        onProgress?.(locale, done, pendingKeys.length);
      }

      if (!dryRun) {
        await writeNestedJson(targetPath, updatedDict);
      }
    }

    results.push({
      locale,
      translatedCount,
      skippedCount,
      previews,
      placeholderFallbacks,
    });
  }

  return results;
}
