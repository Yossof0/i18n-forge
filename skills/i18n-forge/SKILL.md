---
name: i18n-forge
description: Extract hardcoded UI strings from TypeScript/React (.ts/.tsx) files into t() calls, manage nested i18n JSON locales, run incremental LLM translations (Gemini, OpenAI-compatible, Ollama), prune stale keys, and diagnose provider setup using the i18n-forge CLI. Use whenever a user asks to internationalize or localize a TS/React project, extract UI strings, add/update target locale files, prune unused translation keys, or configure and troubleshoot i18n-forge.
---

# i18n-forge Agent Skill

Use `i18n-forge` to automate TypeScript/React internationalization with AST rewrites (`ts-morph`) and incremental LLM translation across Gemini, OpenAI-compatible APIs, and local Ollama models.

> Invoke as `i18n-forge ...` if installed globally / linked, or `node dist/cli.js ...` when running from a local clone of `i18n-forge`.

## Core Workflow (Follow This Order)

1. **Check setup & config first**
   - Look for `i18n-forge.config.json` and `.env` (never print or commit secret values from `.env`).
   - If no config exists yet, preview scaffolding with `i18n-forge init --dry-run`, confirm options with the user, then run `i18n-forge init`.
   - Run `i18n-forge doctor` (or `i18n-forge doctor --skip-translate` to avoid consuming an API call) to confirm auth, endpoint reachability, and model availability.

2. **Preview before mutating files**
   - Always run `--dry-run` before `extract`, `translate`, `run`, `--force`, or `--prune`:
     ```sh
     i18n-forge run --dry-run
     ```
   - Summarize for the user: which files change, how many keys will be extracted/translated/pruned, and any unexpected strings (e.g., internal constants, URLs, or dynamic expressions).

3. **Apply changes**
   - Only run without `--dry-run` after reviewing the preview (or when the user explicitly asks to apply changes directly).
   - For large refactors or `--force` re-translations, confirm scope (`--include` globs / `--targets`) first.

4. **Review & verify output**
   - Inspect generated source and target locale JSON files:
     - `i18n-forge` automatically validates every `{{placeholder}}` variable during translation (order-independent, exact counts); mismatched keys keep their previous translation (on `--force`) or fall back to source text and print a warning. Spot-check and retry any flagged keys.
     - Check `.ts` files for module-level `t(...)` calls (e.g., `export const schema = z.object(...)`). If the app switches languages at runtime without reloading, recommend wrapping those schemas in a factory function `() => z.object(...)`.
   - Run the host project's typecheck/test/build scripts if available to confirm modified imports and `t()` calls compile cleanly.

## Safety Rules

- **Never** write API keys into `i18n-forge.config.json`, source files, or git commits. Keys belong in `.env` (gitignored) or shell env vars (`GEMINI_API_KEY`, `OPENAI_API_KEY`; Ollama requires no key and uses `OLLAMA_HOST` or `http://localhost:11434`).
- **Never** echo secret values when inspecting `.env` or debugging errors.
- **Blank `.env` entries** like `GEMINI_API_KEY=` or `KEY=""` are automatically skipped and do not override shell variables or count toward loaded keys.
- **Offline `translate --prune`:** The LLM provider is initialized lazily — when `0` keys need translating (e.g., running `--prune` in CI against up-to-date locales), no API key or running Ollama instance is required (passing `--force` with non-empty source JSON still initializes the provider).
- **Respect precedence** (highest → lowest):
  1. CLI flags / shell environment variables
  2. `i18n-forge.config.json` / `.env`
  3. Built-in defaults

## CLI Reference

### Global Options (all commands)
| Flag | Description |
| :--- | :--- |
| `-c, --config <path>` | Config file path (default: `i18n-forge.config.json`) |
| `--env-file <path>` | `.env` file path (default: `.env`) |
| `-V, --version` | Print CLI version |
| `-h, --help` | Print command help |

### Commands
| Command | Purpose |
| :--- | :--- |
| `i18n-forge init` | Scaffold `i18n-forge.config.json` (`--force` to overwrite, `--dry-run` to preview) |
| `i18n-forge doctor` | Validate API key/connectivity, model availability, and run a 1-key smoke translation (`--skip-translate` skips live call) |
| `i18n-forge extract` | Scan `.ts`/`.tsx` files, replace UI strings with `t()` calls, and write source JSON |
| `i18n-forge translate` | Incrementally translate missing keys from source JSON into target locales |
| `i18n-forge run` | Execute `extract` and `translate` together in one pass |

### Command Flags
| Flag | Commands | Default | Notes |
| :--- | :--- | :--- | :--- |
| `-i, --include <globs...>` | `init`, `extract`, `run` | `src/**/*.{ts,tsx}` (+ excludes `*.test.*`, `*.spec.*`) | Source file globs |
| `-o, --locales-dir <dir>` | `init`, `extract`, `translate`, `run` | `src/locales` | Locale JSON directory |
| `-s, --source <locale>` | all commands | `en` | Source locale code |
| `-t, --targets <locales...>` | `init`, `translate`, `run` | `es fr` on `init` | Required for `translate`/`run` (via flag or config) |
| `--target <locale>` | `doctor` | first config target or `es` | Target locale for the 1-key check |
| `-p, --provider <name>` | `init`, `doctor`, `translate`, `run` | `gemini` | `gemini`, `openai`, or `ollama` |
| `-m, --model <model>` | `init`, `doctor`, `translate`, `run` | provider default | Override model ID |
| `--base-url <url>` | `init`, `doctor`, `translate`, `run` | provider default | OpenAI-compatible or Ollama base URL |
| `--batch-size <n>` | `init`, `translate`, `run` | `40` | Keys per LLM request (positive integer) |
| `--import-from <pkg>` | `init`, `extract`, `run` | `react-i18next` | Hook package for `.tsx`/`.jsx` (`useTranslation`) |
| `--t-import-from <pkg>` | `init`, `extract`, `run` | `i18next` | Standalone `t()` package for `.ts` / module-level code |
| `-f, --force` | `init`, `translate`, `run` | `false` | Overwrite config (`init`) or re-translate all keys |
| `--prune` | `translate`, `run` | `false` | Delete target keys missing from source JSON (cleans empty parent objects) |
| `--skip-translate` | `doctor` | `false` | Skip the live 1-key translation check |
| `--dry-run` | `init`, `extract`, `translate`, `run` | `false` | Preview changes without writing files |

## Config Schema (`i18n-forge.config.json`)

All keys are optional:

- `include`: `string[]`
- `localesDir`: `string`
- `sourceLocale`: `string`
- `targets`: `string[]`
- `provider`: `"gemini" | "openai" | "ollama"`
- `model`: `string`
- `baseUrl`: `string`
- `batchSize`: `number` (positive integer)
- `i18nImportFrom`: `string`
- `i18nTImportFrom`: `string`
- `force`: `boolean`
- `prune`: `boolean`
- `uiAttributes`: `string[]` (defaults include `title`, `alt`, `placeholder`, `aria-label`, `aria-description`, `aria-placeholder`, `label`, `helperText`, `tooltip`, `description`)
- `uiCallFunctions`: `string[]` (defaults include `toast`, `toast.success`, `toast.error`, `toast.warning`, `toast.info`, `toast.loading`, `toast.message`, `alert`, `confirm`, `prompt`)

## What `extract` Handles Automatically

- **JSX text & allowlisted attributes**, plus **template literal interpolation**: `` `Welcome back, ${user.name}!` `` → `t('key', { name: user.name })` (`"Welcome back, {{name}}!"`). Duplicate expressions are deduplicated; name collisions resolve to `name_2`, etc.
- **Non-JSX `.ts` files**: injects `import { t } from "i18next"` (configurable via `i18nTImportFrom`) instead of `useTranslation()`. Supports toast/dialog calls, argument-index-aware Zod/Yup/Valibot validation messages, and message properties (`message`, `required_error`, `invalid_type_error`, Zod `error`).
- **Automatically skipped**: `console.*`, `logger.*`, `log.*`, test blocks (`describe`, `it`, `test`, `expect`), `new *Error(...)`, existing `t(...)` calls (idempotent), validation prefix/pattern arguments (e.g., `"https://"` in `startsWith("https://", "...")`), `SCREAMING_SNAKE_CASE` codes, URLs, emails, relative paths, tagged templates, and placeholder-only strings.

## Common Recipes

```sh
# 1. Initialize a new project with local Ollama
i18n-forge init --provider ollama --targets de ja --dry-run
i18n-forge init --provider ollama --targets de ja
i18n-forge doctor

# 2. Extract only one directory without calling an LLM
i18n-forge extract --include "src/features/auth/**/*.{ts,tsx}" --dry-run
i18n-forge extract --include "src/features/auth/**/*.{ts,tsx}"

# 3. Add a new target locale incrementally (leaves existing locales untouched)
i18n-forge translate --targets ar --dry-run
i18n-forge translate --targets ar

# 4. Re-translate existing copy and inspect "previous" -> "new" diffs
i18n-forge translate --targets es fr --force --dry-run

# 5. Clean stale keys missing from source JSON (removes empty parent objects)
i18n-forge translate --prune --dry-run
i18n-forge translate --prune

# 6. Use an OpenAI-compatible proxy/endpoint
i18n-forge doctor --provider openai --base-url https://your-endpoint/v1 --model your-model
i18n-forge translate --provider openai --base-url https://your-endpoint/v1 --model your-model
```

## Troubleshooting

| Symptom | Likely Cause & Fix |
| :--- | :--- |
| `No target locales specified` | Pass `--targets <locales...>` or add `"targets"` to `i18n-forge.config.json`. |
| `Config file already exists` on `init` | Pass `--force` to overwrite (preview with `--dry-run` first). |
| `doctor` fails on API key | Add `GEMINI_API_KEY` or `OPENAI_API_KEY` to `.env` or export it in your shell; verify `--env-file` path if non-default. |
| `doctor` says model not found | Check suggested models printed by `doctor`, or override with `--model <id>` / `config.model`. |
| Ollama unreachable | Confirm Ollama is running and check `OLLAMA_HOST` / `--base-url` (default `http://localhost:11434`). Run `ollama pull <model>` if no model is installed. |
| Runtime language switch doesn't update Zod/Yup messages | Module-level `t()` ran at import time. Wrap the schema in a factory function `() => z.object(...)`. |
| Bad `--batch-size` error | Must be a positive integer (`>= 1`). Lower it (e.g., `15–25`) if an LLM drops keys or hits output limits. |
| `unknown command 'doctor'` in a source clone | Rebuild first with `npm run build` so `dist/cli.js` is current. |