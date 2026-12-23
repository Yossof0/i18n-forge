import fs from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_CONFIG,
  DEFAULT_CONFIG_FILE,
  DEFAULT_PROVIDER,
  validateProvider,
  type ForgeFileConfig,
  type ProviderName,
} from "../config.js";

export const DEFAULT_INIT_TARGETS: readonly string[] = ["es", "fr"];

export interface InitOptions {
  configPath?: string;
  cwd?: string;
  force?: boolean;
  dryRun?: boolean;
  include?: string[];
  localesDir?: string;
  sourceLocale?: string;
  targets?: string[];
  provider?: string;
  model?: string;
  baseUrl?: string;
  batchSize?: number;
  i18nImportFrom?: string;
  i18nTImportFrom?: string;
}

export interface InitResult {
  path: string;
  config: ForgeFileConfig;
  content: string;
  overwrote: boolean;
  written: boolean;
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

export async function scaffoldConfig(options: InitOptions = {}): Promise<InitResult> {
  const cwd = options.cwd ?? process.cwd();
  const targetPath = path.resolve(cwd, options.configPath ?? DEFAULT_CONFIG_FILE);

  const provider: ProviderName =
    options.provider !== undefined
      ? validateProvider(options.provider, "init --provider")
      : DEFAULT_PROVIDER;

  if (
    options.batchSize !== undefined &&
    (!Number.isInteger(options.batchSize) || options.batchSize < 1)
  ) {
    throw new Error(
      `Invalid batchSize "${options.batchSize}": expected a positive integer.`
    );
  }

  const overwrote = await fileExists(targetPath);
  if (overwrote && !options.force) {
    throw new Error(
      `Config file already exists: ${targetPath}. Pass --force to overwrite.`
    );
  }

  const config: ForgeFileConfig = {
    include: options.include ? [...options.include] : [...DEFAULT_CONFIG.include],
    localesDir: options.localesDir ?? DEFAULT_CONFIG.localesDir,
    sourceLocale: options.sourceLocale ?? DEFAULT_CONFIG.sourceLocale,
    targets: options.targets ? [...options.targets] : [...DEFAULT_INIT_TARGETS],
    provider,
    ...(options.model !== undefined ? { model: options.model } : {}),
    ...(options.baseUrl !== undefined ? { baseUrl: options.baseUrl } : {}),
    batchSize: options.batchSize ?? DEFAULT_BATCH_SIZE,
    i18nImportFrom: options.i18nImportFrom ?? DEFAULT_CONFIG.i18nImportFrom,
    i18nTImportFrom: options.i18nTImportFrom ?? DEFAULT_CONFIG.i18nTImportFrom,
  };

  const content = `${JSON.stringify(config, null, 2)}\n`;

  if (!options.dryRun) {
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, content, "utf-8");
  }

  return {
    path: targetPath,
    config,
    content,
    overwrote,
    written: !options.dryRun,
  };
}