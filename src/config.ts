import fs from "node:fs/promises";
import path from "node:path";

export type ProviderName = "gemini" | "openai" | "ollama";

export const VALID_PROVIDERS: readonly ProviderName[] = ["gemini", "openai", "ollama"];
export const DEFAULT_CONFIG_FILE = "i18n-forge.config.json";
export const DEFAULT_PROVIDER: ProviderName = "gemini";
export const DEFAULT_BATCH_SIZE = 40;

export interface ForgeConfig {
  /** Glob pattern(s) for source files */
  include: string[];
  /** Directory where locale JSON files are stored */
  localesDir: string;
  /** Source locale code (default: "en") */
  sourceLocale: string;
  /** JSX attributes considered user-facing UI text */
  uiAttributes: string[];
  /** Call expressions whose first arg (and options object) contain UI text */
  uiCallFunctions: string[];
  /** Import source for useTranslation hook (used inside React components) */
  i18nImportFrom: string;
  /** Import source for standalone t() (used in non-JSX .ts files or module scope) */
  i18nTImportFrom: string;
  /** Preview changes without writing files */
  dryRun: boolean;
}

export interface ForgeFileConfig extends Partial<ForgeConfig> {
  /** Target locale codes (e.g., ["es", "fr", "ar"]) */
  targets?: string[];
  /** Default LLM provider */
  provider?: ProviderName;
  /** Default model override for the chosen provider */
  model?: string;
  /** Custom API base URL (used by OpenAI-compatible endpoints and Ollama) */
  baseUrl?: string;
  /** Keys per LLM translation request */
  batchSize?: number;
  /** Re-translate all source keys by default */
  force?: boolean;
  /** Remove stale keys from target locales missing from source */
  prune?: boolean;
}

export interface LoadedConfigFile {
  data: ForgeFileConfig;
  path?: string;
  unknownKeys: string[];
}

export interface ResolvedConfig {
  extract: ForgeConfig;
  targets: string[];
  provider: ProviderName;
  model?: string;
  baseUrl?: string;
  batchSize: number;
  force: boolean;
  prune: boolean;
}

export const DEFAULT_CONFIG: ForgeConfig = {
  include: ["src/**/*.{ts,tsx}", "!**/*.test.{ts,tsx}", "!**/*.spec.{ts,tsx}"],
  localesDir: "src/locales",
  sourceLocale: "en",
  uiAttributes: [
    "title",
    "alt",
    "placeholder",
    "aria-label",
    "aria-description",
    "aria-placeholder",
    "label",
    "helperText",
    "tooltip",
    "description",
  ],
  uiCallFunctions: [
    "toast",
    "toast.success",
    "toast.error",
    "toast.warning",
    "toast.info",
    "toast.loading",
    "toast.message",
    "alert",
    "confirm",
    "prompt",
  ],
  i18nImportFrom: "react-i18next",
  i18nTImportFrom: "i18next",
  dryRun: false,
};

const KNOWN_CONFIG_KEYS = new Set<string>([
  "$schema",
  "include",
  "localesDir",
  "sourceLocale",
  "uiAttributes",
  "uiCallFunctions",
  "i18nImportFrom",
  "i18nTImportFrom",
  "dryRun",
  "targets",
  "provider",
  "model",
  "baseUrl",
  "batchSize",
  "force",
  "prune",
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function assertString(value: unknown, field: string, source: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid "${field}" in ${source}: expected a non-empty string.`);
  }
  return value;
}

function assertStringArray(value: unknown, field: string, source: string): string[] {
  if (
    !Array.isArray(value) ||
    !value.every((item) => typeof item === "string" && item.trim().length > 0)
  ) {
    throw new Error(
      `Invalid "${field}" in ${source}: expected an array of non-empty strings.`
    );
  }
  return value;
}

function assertBoolean(value: unknown, field: string, source: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Invalid "${field}" in ${source}: expected a boolean.`);
  }
  return value;
}

function assertPositiveInt(value: unknown, field: string, source: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid "${field}" in ${source}: expected a positive integer.`);
  }
  return value;
}

export function validateProvider(value: unknown, source: string): ProviderName {
  if (typeof value !== "string" || !VALID_PROVIDERS.includes(value as ProviderName)) {
    throw new Error(
      `Invalid provider "${String(value)}" in ${source}. Valid providers: ${VALID_PROVIDERS.join(", ")}.`
    );
  }
  return value as ProviderName;
}

function validateFileConfig(raw: Record<string, unknown>, source: string): ForgeFileConfig {
  const cfg: ForgeFileConfig = {};

  if ("include" in raw) cfg.include = assertStringArray(raw.include, "include", source);
  if ("localesDir" in raw) cfg.localesDir = assertString(raw.localesDir, "localesDir", source);
  if ("sourceLocale" in raw) {
    cfg.sourceLocale = assertString(raw.sourceLocale, "sourceLocale", source);
  }
  if ("uiAttributes" in raw) {
    cfg.uiAttributes = assertStringArray(raw.uiAttributes, "uiAttributes", source);
  }
  if ("uiCallFunctions" in raw) {
    cfg.uiCallFunctions = assertStringArray(raw.uiCallFunctions, "uiCallFunctions", source);
  }
  if ("i18nImportFrom" in raw) {
    cfg.i18nImportFrom = assertString(raw.i18nImportFrom, "i18nImportFrom", source);
  }
  if ("i18nTImportFrom" in raw) {
    cfg.i18nTImportFrom = assertString(raw.i18nTImportFrom, "i18nTImportFrom", source);
  }
  if ("dryRun" in raw) cfg.dryRun = assertBoolean(raw.dryRun, "dryRun", source);
  if ("targets" in raw) cfg.targets = assertStringArray(raw.targets, "targets", source);
  if ("provider" in raw) cfg.provider = validateProvider(raw.provider, source);
  if ("model" in raw) cfg.model = assertString(raw.model, "model", source);
  if ("baseUrl" in raw) cfg.baseUrl = assertString(raw.baseUrl, "baseUrl", source);
  if ("batchSize" in raw) {
    cfg.batchSize = assertPositiveInt(raw.batchSize, "batchSize", source);
  }
  if ("force" in raw) cfg.force = assertBoolean(raw.force, "force", source);
  if ("prune" in raw) cfg.prune = assertBoolean(raw.prune, "prune", source);

  return cfg;
}

export async function loadConfigFile(
  explicitPath?: string,
  cwd = process.cwd()
): Promise<LoadedConfigFile> {
  const targetPath = path.resolve(cwd, explicitPath ?? DEFAULT_CONFIG_FILE);

  let rawText: string;
  try {
    rawText = await fs.readFile(targetPath, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" && !explicitPath) {
      return { data: {}, unknownKeys: [] };
    }
    if (code === "ENOENT") {
      throw new Error(`Config file not found: ${targetPath}`);
    }
    throw new Error(
      `Failed to read config file ${targetPath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(
      `Invalid JSON in config file ${targetPath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  if (!isPlainObject(parsed)) {
    throw new Error(`Config file ${targetPath} must contain a JSON object.`);
  }

  const unknownKeys = Object.keys(parsed).filter((key) => !KNOWN_CONFIG_KEYS.has(key));
  const data = validateFileConfig(parsed, targetPath);

  return { data, path: targetPath, unknownKeys };
}

export function resolveConfig(
  fileConfig: ForgeFileConfig,
  cliOverrides: Omit<ForgeFileConfig, "provider"> & { provider?: string }
): ResolvedConfig {
  const provider =
    cliOverrides.provider !== undefined
      ? validateProvider(cliOverrides.provider, "CLI --provider")
      : (fileConfig.provider ?? DEFAULT_PROVIDER);

  return {
    extract: {
      include: cliOverrides.include ?? fileConfig.include ?? DEFAULT_CONFIG.include,
      localesDir:
        cliOverrides.localesDir ?? fileConfig.localesDir ?? DEFAULT_CONFIG.localesDir,
      sourceLocale:
        cliOverrides.sourceLocale ?? fileConfig.sourceLocale ?? DEFAULT_CONFIG.sourceLocale,
      uiAttributes:
        cliOverrides.uiAttributes ?? fileConfig.uiAttributes ?? DEFAULT_CONFIG.uiAttributes,
      uiCallFunctions:
        cliOverrides.uiCallFunctions ??
        fileConfig.uiCallFunctions ??
        DEFAULT_CONFIG.uiCallFunctions,
      i18nImportFrom:
        cliOverrides.i18nImportFrom ??
        fileConfig.i18nImportFrom ??
        DEFAULT_CONFIG.i18nImportFrom,
      i18nTImportFrom:
        cliOverrides.i18nTImportFrom ??
        fileConfig.i18nTImportFrom ??
        DEFAULT_CONFIG.i18nTImportFrom,
      dryRun: cliOverrides.dryRun ?? fileConfig.dryRun ?? DEFAULT_CONFIG.dryRun,
    },
    targets: cliOverrides.targets ?? fileConfig.targets ?? [],
    provider,
    model: cliOverrides.model ?? fileConfig.model,
    baseUrl: cliOverrides.baseUrl ?? fileConfig.baseUrl,
    batchSize: cliOverrides.batchSize ?? fileConfig.batchSize ?? DEFAULT_BATCH_SIZE,
    force: cliOverrides.force ?? fileConfig.force ?? false,
    prune: cliOverrides.prune ?? fileConfig.prune ?? false,
  };
}