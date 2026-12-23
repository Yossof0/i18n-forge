export type ProviderName = "gemini" | "openai" | "ollama";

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