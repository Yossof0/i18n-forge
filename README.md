<div align="center">

# i18n-forge

**AST-powered hardcoded UI string extractor & multi-provider LLM auto-translator for TypeScript/React codebases.**

Retrofit single-language apps for internationalization in seconds — not sprints.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7+-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20+-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![AST Engine](https://img.shields.io/badge/AST-ts--morph-111827?style=for-the-badge)](https://ts-morph.com/)
[![Vitest](https://img.shields.io/badge/Tested_with-Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-F7DF1E?style=for-the-badge)](./LICENSE)

<!-- Uncomment after pushing to GitHub and replace YOUR_USERNAME:
[![Stars](https://img.shields.io/github/stars/YOUR_USERNAME/i18n-forge?style=for-the-badge&logo=github)](https://github.com/YOUR_USERNAME/i18n-forge/stargazers)
[![Issues](https://img.shields.io/github/issues/YOUR_USERNAME/i18n-forge?style=for-the-badge)](https://github.com/YOUR_USERNAME/i18n-forge/issues)
[![Last Commit](https://img.shields.io/github/last-commit/YOUR_USERNAME/i18n-forge?style=for-the-badge)](https://github.com/YOUR_USERNAME/i18n-forge/commits)
-->

[Features](#-features) • [Quick Start](#-quick-start) • [Before & After](#-before--after) • [CLI Reference](#-cli-reference) • [Providers](#-providers) • [Architecture](#-architecture) • [Roadmap](#-roadmap)

</div>

---

## Why i18n-forge?

Retrofitting an existing React/TypeScript app for `i18n` usually means manually hunting down JSX text, wiring `useTranslation()` into dozens of components, inventing consistent key names, and copy-pasting JSON files across languages.

**i18n-forge** automates the entire pipeline using real **AST codemods** (no fragile regexes) and **zero-bloat native `fetch` LLM providers** — supporting cloud models (**Gemini**, **OpenAI**) and completely offline local inference (**Ollama**).

---

## ✨ Features

- **Real TypeScript AST Codemods (`ts-morph`)** — Rewrites `JsxText` and allowlisted `JsxAttribute` literals (including `attr={"..."}`) while preserving surrounding formatting and comments.
- **Automatic Hook & Import Injection** — Inserts `const { t } = useTranslation();` into enclosing React components (even expanding concise arrow functions `() => <div />`) and merges into existing imports instead of duplicating them.
- **Deterministic, Collision-Safe Keys** — Generates readable namespaced keys like `login_card.welcome_back`, deduplicates identical copy inside the same namespace, and appends suffixes (`_2`, `_3`) only on true collisions.
- **Incremental Translation Diffing** — Only sends *missing* keys to the LLM so manually reviewed translations are never overwritten. Pass `--force` to refresh existing keys on demand (while preserving unrelated extra keys).
- **Safe `--dry-run` Previews** — Inspect extracted keys or preview up to 25 translated lines per locale (including `"previous" -> "new"` diffs with `--force`) before touching disk.
- **Loud, Predictable Failures** — `translate` exits non-zero if `<source>.json` is missing, malformed, or empty instead of silently succeeding with `0` keys.
- **Pluggable Providers, Zero SDK Bloat** — Powered by native Node.js `fetch` with strict JSON-mode enforcement across Gemini, OpenAI, and Ollama.
- **Noise-Filtering Heuristics** — Automatically skips single characters, numbers, punctuation-only strings, URLs, and dynamic expressions.

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** `>= 20.0.0`

### Install & Build

```bash
git clone [https://github.com/Yossof0/i18n-forge.git](https://github.com/Yossof0/i18n-forge.git)
cd i18n-forge
npm install
npm run build
```

*(Optional)* Link the CLI globally so you can run `i18n-forge` instead of `node dist/cli.js`:

```bash
npm link
```

### Run Your First Extraction & Translation

<details open>
<summary><strong>Fish Shell</strong></summary>

```fish
# Prompt silently so your API key is never saved to shell history
read -s -gx -P "GEMINI_API_KEY: " GEMINI_API_KEY

# 1. Preview extraction without modifying source files
node dist/cli.js extract --include "src/**/*.tsx" --dry-run

# 2. Extract hardcoded strings & auto-translate into ES, FR, and AR
node dist/cli.js run --targets es fr ar --provider gemini

# 3. Preview forced re-translations without overwriting existing files
node dist/cli.js translate --targets es --provider gemini --force --dry-run

# 4. Translate 100% offline with Ollama
node dist/cli.js translate --targets de ja --provider ollama --model qwen2.5:7b
```

</details>

<details>
<summary><strong>Bash / Zsh</strong></summary>

```bash
export GEMINI_API_KEY="your-api-key"

# 1. Preview extraction without modifying source files
node dist/cli.js extract --include "src/**/*.tsx" --dry-run

# 2. Extract hardcoded strings & auto-translate into ES, FR, and AR
node dist/cli.js run --targets es fr ar --provider gemini

# 3. Re-translate all keys with OpenAI
export OPENAI_API_KEY="your-api-key"
node dist/cli.js translate --targets es fr --provider openai --force

# 4. Translate 100% offline with Ollama
node dist/cli.js translate --targets de ja --provider ollama --model qwen2.5:7b
```

</details>

---

## 🔄 Before & After

### Input (`LoginCard.tsx`)

```tsx
export function LoginCard() {
  return (
    <form>
      <h1>Welcome back</h1>
      <input placeholder="Enter your email" />
      <button type="submit">Sign in</button>
    </form>
  );
}
```

### Transformed (`LoginCard.tsx`)

```tsx
import { useTranslation } from "react-i18next";

export function LoginCard() {
  const { t } = useTranslation();
  return (
    <form>
      <h1>{t('login_card.welcome_back')}</h1>
      <input placeholder={t('login_card.enter_your_email')} />
      <button type="submit">{t('login_card.sign_in')}</button>
    </form>
  );
}
```

### Generated Locales

```json
// src/locales/en.json
{
  "login_card": {
    "enter_your_email": "Enter your email",
    "sign_in": "Sign in",
    "welcome_back": "Welcome back"
  }
}
```

```json
// src/locales/es.json
{
  "login_card": {
    "enter_your_email": "Introduce tu correo electrónico",
    "sign_in": "Iniciar sesión",
    "welcome_back": "Bienvenido de nuevo"
  }
}
```

```json
// src/locales/fr.json
{
  "login_card": {
    "enter_your_email": "Entrez votre e-mail",
    "sign_in": "Se connecter",
    "welcome_back": "Bon retour"
  }
}
```

```json
// src/locales/ar.json
{
  "login_card": {
    "enter_your_email": "أدخل بريدك الإلكتروني",
    "sign_in": "تسجيل الدخول",
    "welcome_back": "أهلاً بك مجدداً"
  }
}
```

---

## 🧰 CLI Reference

### Commands

| Command | Description |
| :--- | :--- |
| `extract` | Scans source files, replaces UI strings with `t('key')`, injects `useTranslation()`, and writes `<source>.json`. |
| `translate` | Diffs `<source>.json` against target locale files and translates missing keys (or all keys with `--force`). |
| `run` | Executes `extract` followed by `translate` in a single command. |

### Options

| Flag | Commands | Default | Description |
| :--- | :--- | :--- | :--- |
| `-i, --include <globs...>` | `extract`, `run` | `src/**/*.{ts,tsx}` *(excludes tests/specs)* | Glob pattern(s) for source files. |
| `-o, --locales-dir <dir>` | All | `src/locales` | Directory containing locale JSON files. |
| `-s, --source <locale>` | All | `en` | Source locale code. |
| `-t, --targets <locales...>` | `translate`, `run` | *(required)* | Target locale codes (e.g., `es fr ar de ja`). |
| `-p, --provider <name>` | `translate`, `run` | `gemini` | LLM provider: `gemini`, `openai`, or `ollama`. |
| `-m, --model <model>` | `translate`, `run` | Provider default | Override the default model ID. |
| `--import-from <pkg>` | `extract`, `run` | `react-i18next` | Module specifier to import `useTranslation` from. |
| `--batch-size <n>` | `translate` | `40` | Number of keys sent per LLM request. |
| `-f, --force` | `translate`, `run` | `false` | Re-translate all source keys, overwriting existing target values. |
| `--dry-run` | All | `false` | Preview extractions or translations without writing files. |

### Allowlisted JSX Attributes

By default, `extract` targets `JsxText` nodes and the following user-facing attributes:

`title` · `alt` · `placeholder` · `aria-label` · `aria-description` · `aria-placeholder` · `label` · `helperText` · `tooltip` · `description`

---

## 🔌 Providers

| Provider | Environment Variable | Default Model | Transport & Notes |
| :--- | :--- | :--- | :--- |
| **`gemini`** | `GEMINI_API_KEY` | `gemini-3.5-flash-lite` | Sends key via `x-goog-api-key` header; JSON `responseMimeType`. |
| **`openai`** | `OPENAI_API_KEY` | `gpt-4o-mini` | Uses `response_format: { type: "json_object" }`. |
| **`ollama`** | `OLLAMA_HOST` *(optional)* | `llama3.1` | Fully local offline inference (`http://localhost:11434`). |

> [!TIP]
> All providers share a strict localization prompt that preserves keys, placeholders (`{{name}}`, `{0}`, `%s`), and HTML/JSX tags. If a model drops a key in a batch response, `i18n-forge` falls back to the existing translation or source value rather than writing `undefined`.

> [!WARNING]
> Never commit API keys or `.env` files to version control. Always pass keys via environment variables or ignored local `.env` files.

---

## 🏗 Architecture

```text
i18n-forge/
├── src/
│   ├── cli.ts                  # Commander CLI (extract, translate, run)
│   ├── config.ts               # Defaults & config interfaces
│   ├── extractor/
│   │   ├── ast-extractor.ts    # ts-morph AST walker & codemod engine
│   │   └── key-generator.ts    # Deterministic, collision-safe key builder
│   ├── providers/
│   │   ├── index.ts            # Provider factory
│   │   ├── types.ts            # TranslationProvider contract
│   │   ├── prompt.ts           # Shared i18n-safe prompt & JSON parser
│   │   ├── gemini.ts           # Google Gemini REST provider
│   │   ├── openai.ts           # OpenAI Chat Completions provider
│   │   └── ollama.ts           # Local Ollama provider
│   ├── translator/
│   │   └── translator.ts       # Strict source loading, diffing, batching & merging
│   └── utils/
│       └── json.ts             # Read / write / flatten / unflatten helpers
├── tests/
│   ├── extract.test.ts         # Vitest AST extraction test suite
│   └── fixtures/               # Input / expected TSX & JSON fixtures
├── vitest.config.ts
├── tsconfig.json
├── package.json
└── LICENSE
```

---

## 🧪 Development & Testing

| Script | Command | Description |
| :--- | :--- | :--- |
| Build | `npm run build` | Compile TypeScript (`src/` → `dist/`). |
| Dev | `npm run dev -- <args>` | Run CLI directly via `tsx`. |
| Typecheck | `npm run typecheck` | Run `tsc --noEmit` in strict mode. |
| Test | `npm test` | Run Vitest AST fixture test suite. |
| Watch | `npm run test:watch` | Run Vitest in watch mode. |

---

## 🗺 Roadmap

- [x] `ts-morph` AST extraction for `JsxText` & allowlisted `JsxAttribute` nodes
- [x] Collision-safe namespaced key generation & idempotent re-runs
- [x] Pluggable REST providers (Gemini, OpenAI, Ollama)
- [x] Incremental diffing, batching, `--force`, `--dry-run` previews, and strict source validation
- [x] Vitest AST fixture test suite
- [ ] Template literal interpolation (`` `Hello, ${name}!` `` → `t('key', { name })`)
- [ ] Non-JSX `.ts` extraction (toast messages, validation schemas, error copy)
- [ ] `i18n-forge.config.json` and automatic `.env` loading
- [ ] `doctor` command to validate keys & list available models
- [ ] GitHub Actions CI workflow (build, typecheck, Vitest)

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Make sure `npm test`, `npm run typecheck`, and `npm run build` all pass
4. Open a pull request

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](./LICENSE) for more information.