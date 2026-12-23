export type ProviderName = 'gemini' | 'openai' | 'ollama';

export interface ForgeConfig {
  /** Glob pattern(s) for source files */
  include: string[];
  /** Directory where locale JSON files are stored */
  localesDir: string;
  /** Source locale code (default: "en") */
  sourceLocale: string;
  /** JSX attributes considered user-facing UI text */
  uiAttributes: string[];
  /** Import source for useTranslation hook */
  i18nImportFrom: string;
  /** Preview changes without writing files */
  dryRun: boolean;
}

export const DEFAULT_CONFIG: ForgeConfig = {
  include: ['src/**/*.{ts,tsx}', '!**/*.test.{ts,tsx}', '!**/*.spec.{ts,tsx}'],
  localesDir: 'src/locales',
  sourceLocale: 'en',
  uiAttributes: [
    'title',
    'alt',
    'placeholder',
    'aria-label',
    'aria-description',
    'aria-placeholder',
    'label',
    'helperText',
    'tooltip',
    'description',
  ],
  i18nImportFrom: 'react-i18next',
  dryRun: false,
};