import fs from "node:fs/promises";
import path from "node:path";
import { readFlatJson, writeNestedJson, type FlatDict } from "../utils/json.js";

export interface PruneLocalesOptions {
  localesDir: string;
  sourceLocale: string;
  targetLocales: string[];
  dryRun?: boolean;
}

export interface PrunedEntry {
  key: string;
  value: string;
}

export interface PruneLocaleResult {
  locale: string;
  filePath: string;
  existed: boolean;
  prunedCount: number;
  keptCount: number;
  pruned: PrunedEntry[];
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return false;
    throw err;
  }
}

export async function pruneLocales(
  options: PruneLocalesOptions
): Promise<PruneLocaleResult[]> {
  const sourcePath = path.join(options.localesDir, `${options.sourceLocale}.json`);
  if (!(await fileExists(sourcePath))) {
    throw new Error(`Source locale file not found: ${sourcePath}`);
  }

  const sourceDict = await readFlatJson(sourcePath);
  const uniqueTargets = [...new Set(options.targetLocales)];
  const results: PruneLocaleResult[] = [];

  for (const locale of uniqueTargets) {
    if (locale === options.sourceLocale) continue;

    const targetPath = path.join(options.localesDir, `${locale}.json`);
    if (!(await fileExists(targetPath))) {
      results.push({
        locale,
        filePath: targetPath,
        existed: false,
        prunedCount: 0,
        keptCount: 0,
        pruned: [],
      });
      continue;
    }

    const targetDict = await readFlatJson(targetPath);
    const keptDict: FlatDict = {};
    const pruned: PrunedEntry[] = [];

    for (const [key, value] of Object.entries(targetDict)) {
      if (Object.hasOwn(sourceDict, key)) {
        keptDict[key] = value;
      } else {
        pruned.push({ key, value });
      }
    }

    pruned.sort((a, b) => a.key.localeCompare(b.key));

    if (pruned.length > 0 && !options.dryRun) {
      await writeNestedJson(targetPath, keptDict);
    }

    results.push({
      locale,
      filePath: targetPath,
      existed: true,
      prunedCount: pruned.length,
      keptCount: Object.keys(keptDict).length,
      pruned,
    });
  }

  return results;
}