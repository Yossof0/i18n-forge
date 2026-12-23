<div align="center">

<h1>i18n-forge</h1>

<p><strong>AST-powered UI string extractor &amp; incremental LLM auto-translator for TypeScript and React.</strong></p>

<p>
  <a href="https://github.com/Yossof0/i18n-forge/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/Yossof0/i18n-forge/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI&labelColor=0f172a" alt="CI Status" />
  </a>
  <a href="https://github.com/Yossof0/i18n-forge/releases/tag/v1.0.0">
    <img src="https://img.shields.io/github/v/release/Yossof0/i18n-forge?style=flat-square&logo=github&logoColor=white&label=Release&color=38bdf8&labelColor=0f172a" alt="Latest Release" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/github/license/Yossof0/i18n-forge?style=flat-square&color=eab308&label=License&labelColor=0f172a" alt="MIT License" />
  </a>
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-22c55e?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=0f172a" alt="Node.js >= 20" />
  <img src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square&logo=typescript&logoColor=white&labelColor=0f172a" alt="TypeScript ESM" />
  <img src="https://img.shields.io/badge/Tested%20with-Vitest-6e9f18?style=flat-square&logo=vitest&logoColor=white&labelColor=0f172a" alt="Tested with Vitest" />
</p>

<p>
  <img src="https://img.shields.io/badge/Provider-Gemini-4285f4?style=flat-square&labelColor=0f172a" alt="Gemini Provider" />
  <img src="https://img.shields.io/badge/Provider-OpenAI--Compatible-10a37f?style=flat-square&labelColor=0f172a" alt="OpenAI-Compatible Provider" />
  <img src="https://img.shields.io/badge/Provider-Ollama%20(Local)-38bdf8?style=flat-square&labelColor=0f172a" alt="Ollama Local Provider" />
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#features">Features</a> &nbsp;·&nbsp;
  <a href="#cli-commands">Commands</a> &nbsp;·&nbsp;
  <a href="#configuration">Configuration</a> &nbsp;·&nbsp;
  <a href="#providers">Providers</a> &nbsp;·&nbsp;
  <a href="#ai-agent-skill">AI Skill</a> &nbsp;·&nbsp;
  <a href="#roadmap">Roadmap</a> &nbsp;·&nbsp;
  <a href="#contributing">Contributing</a>
</p>

</div>

---

Stop grepping JSX for hardcoded strings and translating JSON files by hand. **`i18n-forge`** parses `.ts` and `.tsx` files with the TypeScript Compiler API (`ts-morph`), rewrites user-facing copy into deterministic `t('key')` calls, builds nested source JSON, and incrementally translates only missing keys using Gemini, OpenAI-compatible APIs, or local Ollama models.

## Before &amp; After

**React Component (`.tsx`) — JSX text, attributes &amp; template interpolation**

```tsx
// Before
export function Greeting({ user, amount, formatPrice }: Props) {
  return (
    <section>
      <h1>{`Welcome back, ${user.name}!`}</h1>
      <p>{`Total: ${formatPrice(amount)}`}</p>
      <input placeholder="Enter your email" />
      <button>Sign in</button>
    </section>
  );
}
```

```tsx
// After
import { useTranslation } from "react-i18next";

export function Greeting({ user, amount, formatPrice }: Props) {
  const { t } = useTranslation();
  return (
    <section>
      <h1>{t('greeting.welcome_back_name', { name: user.name })}</h1>
      <p>{t('greeting.total_value', { value: formatPrice(amount) })}</p>
      <input placeholder={t('greeting.enter_your_email')} />
      <button>{t('greeting.sign_in')}</button>
    </section>
  );
}
```

**Non-JSX Module (`.ts`) — toasts &amp; Zod/Yup validation (no Rules of Hooks violation)**

```ts
// Before
export const schema = z
  .string({ required_error: "Email is required" })
  .startsWith("https://", "Must start with https://");

export const notify = (left: number) => toast.warning(`Only ${left} attempts left`);
```

```ts
// After
import { t } from "i18next";

export const schema = z
  .string({ required_error: t('auth_schema.email_is_required') })
  .startsWith("https://", t('auth_schema.must_start_with_https'));

export const notify = (left: number) =>
  toast.warning(t('auth_schema.only_left_attempts_left', { left }));
```

**Generated Source Locale (`en.json`)**

```json
{
  "greeting": {
    "welcome_back_name": "Welcome back, {{name}}!",
    "total_value": "Total: {{value}}",
    "enter_your_email": "Enter your email",
    "sign_in": "Sign in"
  }
}
```

---

## Features

| Capability | What it does |
| :--- | :--- |
| **AST Extraction** | Rewrites JSX text, allowlisted attributes (`title`, `alt`, `placeholder`, `aria-*`, `label`, `helperText`, `tooltip`, `description`), and direct JSX expressions via `ts-morph`. |
| **Template Interpolation** | Turns `` `Hello, ${name}!` `` into `t('key', { name })` (`"Hello, {{name}}!"`), deduplicates repeated expressions, resolves collisions (`name`, `name_2`), and maps complex calls to `value`. |
| **Non-JSX `.ts` Support** | Extracts copy from `toast` / `toast.*` / `toast.promise`, `alert`, `confirm`, `prompt`, Zod/Yup/Valibot validation messages (argument-index aware), and message properties (`message`, `required_error`, `invalid_type_error`, Zod `error`). |
| **Smart Import Injection** | Uses `useTranslation()` inside React components (`.tsx`/`.jsx`) and standalone `import { t } from "i18next"` in `.ts` files or module-level code. |
| **Incremental Translation** | Sends only missing keys in configurable batches (`--batch-size`), validates `{{placeholder}}` preservation (order-independent, exact counts) with safe fallbacks, and supports `--force`, `--prune` (offline when `0` keys need translating), and `--dry-run` previews. |
| **Zero-Dep Providers &amp; Env** | Pure REST integrations for Gemini, OpenAI-compatible APIs, and Ollama, plus a built-in `.env` parser that skips blank/empty `KEY=` lines and never overwrites existing shell variables. |
| **Built-in Diagnostics** | `i18n-forge doctor` validates API keys, endpoint reachability, model availability, and runs a 1-key live translation check. |

### Safety Filters

To avoid corrupting code or translating internals, the extractor automatically skips:

- `console.*`, `logger.*`, `log.*`, test blocks (`describe`, `it`, `test`, `expect`), and `new *Error(...)`
- Existing `t(...)` calls (fully idempotent across repeated runs)
- Validation pattern/prefix arguments (e.g., `"https://"` in `startsWith("https://", "...")`)
- `SCREAMING_SNAKE_CASE` codes, URLs, emails, relative file paths, tagged template literals, and placeholder-only strings like `` `${first} ${last}` ``

### Placeholder Validation &amp; Offline Pruning

- **`{{placeholder}}` preservation:** Every translated value is checked against the source string's `{{var}}` tokens (order-independent, exact counts). If a model renames, drops, duplicates, or invents a placeholder, `i18n-forge` prints a warning and keeps the previous translation (on `--force`) or falls back to the source string (for new keys).
- **Offline `translate --prune`:** The LLM provider is initialized lazily — when `0` keys need translating (such as pruning stale keys in CI against up-to-date locales), no API key or running Ollama instance is required. *(Passing `--force` with non-empty source JSON still initializes the provider.)*

---

## Quick Start

### 1. Install `i18n-forge`

Requires **Node.js ≥ 20.0.0** (ESM).

> **Note:** `i18n-forge` is distributed as a prebuilt [GitHub Release tarball](https://github.com/Yossof0/i18n-forge/releases/tag/v1.0.0) rather than on the npm registry. Download the `.tgz` asset before running `npm install` so it works across all npm versions, including npm 12+ where direct remote URL fetching is blocked with `EALLOWREMOTE`.

**Option A — Global install (recommended)**

```sh
curl -fsSL -o /tmp/i18n-forge-1.0.0.tgz \
  [https://github.com/Yossof0/i18n-forge/releases/download/v1.0.0/i18n-forge-1.0.0.tgz](https://github.com/Yossof0/i18n-forge/releases/download/v1.0.0/i18n-forge-1.0.0.tgz)

# Optional: verify the SHA-256 digest recorded on the GitHub Release
echo "38d0d9878b6727423af7b4667f06a300e990c656017e741cb5afe571d246ed27  /tmp/i18n-forge-1.0.0.tgz" | sha256sum -c -

npm install -g /tmp/i18n-forge-1.0.0.tgz
rm -f /tmp/i18n-forge-1.0.0.tgz

i18n-forge --version
```

**Option B — Add to a project as a `devDependency`**

```sh
curl -fsSL -o /tmp/i18n-forge-1.0.0.tgz \
  [https://github.com/Yossof0/i18n-forge/releases/download/v1.0.0/i18n-forge-1.0.0.tgz](https://github.com/Yossof0/i18n-forge/releases/download/v1.0.0/i18n-forge-1.0.0.tgz)
npm install --save-dev /tmp/i18n-forge-1.0.0.tgz
rm -f /tmp/i18n-forge-1.0.0.tgz

npx i18n-forge --help
```

**Option C — Build from source**

Avoid installing directly from `github:Yossof0/i18n-forge#v1.0.0` or GitHub's auto-generated *Source code* archives — they omit the compiled `dist/` directory, and there is no `prepare` script to build it automatically.

```sh
git clone [https://github.com/Yossof0/i18n-forge.git](https://github.com/Yossof0/i18n-forge.git)
cd i18n-forge
npm install
npm run build
```

*(Optionally run `npm link` to invoke `i18n-forge` globally, or call `node dist/cli.js` directly.)*

### 2. Initialize config &amp; environment

```sh
i18n-forge init
```

Create a `.env` file with your provider key (or run `cp .env.example .env` if working from a cloned repo — see [`.env.example`](./.env.example)), for example `GEMINI_API_KEY=...`, or export it in your shell.

> **Fish shell:**
> ```fish
> set -gx GEMINI_API_KEY "your_api_key_here"
> ```

### 3. Verify &amp; run

```sh
# Check API key, endpoint, model availability & 1-key smoke translation
i18n-forge doctor

# Preview extraction + translation without writing files
i18n-forge run --dry-run

# Apply changes & write locale JSON files
i18n-forge run
```

---

## CLI Commands

| Command | Description |
| :--- | :--- |
| `i18n-forge init` | Scaffold `i18n-forge.config.json` (supports `--force`, `--dry-run`, and flag defaults) |
| `i18n-forge doctor` | Validate API key / connectivity, model availability, and run a 1-key live translation |
| `i18n-forge extract` | Scan `.ts`/`.tsx` files, replace UI strings with `t()` calls, and write source JSON |
| `i18n-forge translate` | Incrementally translate missing keys from source JSON into target locales |
| `i18n-forge run` | Execute `extract` and `translate` together in a single pass |

### Global Options

| Flag | Description |
| :--- | :--- |
| `-c, --config <path>` | Path to config file (default: `i18n-forge.config.json`) |
| `--env-file <path>` | Path to `.env` file (default: `.env`) |
| `-V, --version` | Print CLI version |
| `-h, --help` | Print command help |

### Common Workflows

```sh
# Preview only extraction without touching source files
i18n-forge extract --dry-run

# Re-translate existing keys and preview "previous" -> "new" diffs
i18n-forge translate --targets es fr ar --force --dry-run

# Remove stale target keys missing from source JSON (works offline when up-to-date)
i18n-forge translate --prune --dry-run
i18n-forge translate --prune

# Check provider connectivity & model name without calling generation
i18n-forge doctor --skip-translate

# Override provider/model on the fly (overrides config file)
i18n-forge translate --provider ollama --model qwen2.5:7b --targets de ja
```

### Command Flags Reference

| Flag | Commands | Default | Description |
| :--- | :--- | :--- | :--- |
| `-i, --include <globs...>` | `init`, `extract`, `run` | `src/**/*.{ts,tsx}` (+ excludes tests) | Source file globs |
| `-o, --locales-dir <dir>` | `init`, `extract`, `translate`, `run` | `src/locales` | Directory for locale JSON files |
| `-s, --source <locale>` | all commands | `en` | Source locale code |
| `-t, --targets <locales...>` | `init`, `translate`, `run` | — (`es fr` on `init`) | Target locale codes |
| `--target <locale>` | `doctor` | first config target or `es` | Target locale for the 1-key check |
| `-p, --provider <name>` | `init`, `doctor`, `translate`, `run` | `gemini` | `gemini`, `openai`, or `ollama` |
| `-m, --model <model>` | `init`, `doctor`, `translate`, `run` | provider default | Override model ID |
| `--base-url <url>` | `init`, `doctor`, `translate`, `run` | provider default | Custom OpenAI-compatible or Ollama URL |
| `--batch-size <n>` | `init`, `translate`, `run` | `40` | Keys per LLM request |
| `--import-from <pkg>` | `init`, `extract`, `run` | `react-i18next` | Hook package for `.tsx`/`.jsx` components |
| `--t-import-from <pkg>` | `init`, `extract`, `run` | `i18next` | Standalone `t()` package for `.ts` files |
| `-f, --force` | `init`, `translate`, `run` | `false` | Overwrite config (`init`) or re-translate all keys |
| `--prune` | `translate`, `run` | `false` | Delete target keys missing from source JSON |
| `--skip-translate` | `doctor` | `false` | Skip the live 1-key translation check |
| `--dry-run` | `init`, `extract`, `translate`, `run` | `false` | Preview changes without writing files |

---

## Configuration

Every field in `i18n-forge.config.json` is optional and validated at load time:

```json
{
  "include": ["src/**/*.{ts,tsx}", "!**/*.test.{ts,tsx}", "!**/*.spec.{ts,tsx}"],
  "localesDir": "src/locales",
  "sourceLocale": "en",
  "targets": ["es", "fr", "ar"],
  "provider": "gemini",
  "model": "gemini-3.5-flash-lite",
  "batchSize": 40,
  "i18nImportFrom": "react-i18next",
  "i18nTImportFrom": "i18next",
  "force": false,
  "prune": false,
  "uiAttributes": [
    "title",
    "alt",
    "placeholder",
    "aria-label",
    "aria-description",
    "aria-placeholder",
    "label",
    "helperText",
    "tooltip",
    "description"
  ],
  "uiCallFunctions": [
    "toast",
    "toast.success",
    "toast.error",
    "toast.warning",
    "toast.info",
    "toast.loading",
    "toast.message",
    "alert",
    "confirm",
    "prompt"
  ]
}
```

### Precedence (Highest → Lowest)

1. **CLI flags &amp; shell environment variables**
2. **`i18n-forge.config.json` &amp; `.env`** *(blank, whitespace-only, and empty quoted `KEY=""` lines are skipped)*
3. **Built-in defaults**

> Never store API keys in `i18n-forge.config.json`. Keep secrets in `.env` (gitignored) or your shell environment.

---

## Providers

| Provider | Flag | Auth Env Var | Notes |
| :--- | :--- | :--- | :--- |
| **Google Gemini** | `--provider gemini` *(default)* | `GEMINI_API_KEY` | Uses `x-goog-api-key` header and strict JSON-mode prompts (tested with `gemini-3.5-flash-lite`). |
| **OpenAI &amp; Compatible** | `--provider openai` | `OPENAI_API_KEY` | Works with OpenAI or any compatible endpoint via `--base-url` / `baseUrl`. |
| **Ollama (Local)** | `--provider ollama` | *None required* | Connects to `OLLAMA_HOST` or `http://localhost:11434` (override with `--base-url`). |

---

## AI Agent Skill

`i18n-forge` ships a self-contained Agent Skill at [`skills/i18n-forge/SKILL.md`](./skills/i18n-forge/SKILL.md) (also included in the release tarball) so AI coding agents and chat assistants can manage your localization workflow directly — running `doctor` checks, previewing with `--dry-run`, applying safe AST extractions, spot-checking `{{placeholder}}` warnings, and avoiding secret leaks.

### How to Import the Skill Into Your AI Tool

#### 1. Coding Agents with Skill Directories

Copy (or symlink) the `skills/i18n-forge/` folder into your project's or global skills directory:

```sh
# Shared project-level convention (.agents/skills/)
mkdir -p .agents/skills
cp -r path/to/i18n-forge/skills/i18n-forge .agents/skills/

# Claude Code (project-level — or use ~/.claude/skills/ for all repos)
mkdir -p .claude/skills
cp -r path/to/i18n-forge/skills/i18n-forge .claude/skills/
```

*(If installed globally from the release tarball, use `$(npm root -g)/i18n-forge/skills/i18n-forge` as the source path.)* To keep it automatically synced with a local clone, replace `cp -r` with a symlink (`ln -s /abs/path/to/i18n-forge/skills/i18n-forge .claude/skills/i18n-forge`).

#### 2. Instruction-File / Rule-Based Assistants

If your assistant reads a single instruction or rules file instead of a `skills/` folder:

- **`AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md`:** copy the body of `skills/i18n-forge/SKILL.md` (below the `---` YAML frontmatter) into your instructions file, or link to it if your tool follows file references.
- **Cursor / Windsurf:** paste the body into a project rule file (e.g., `.cursor/rules/i18n-forge.mdc`) and add your tool's own frontmatter (`description`, `alwaysApply`, etc.). Check your tool's current docs if it uses a different folder or rule format.

#### 3. Chat &amp; Web AI Assistants (Claude Projects, ChatGPT Projects / Custom GPTs, Gemini Gems)

Upload `skills/i18n-forge/SKILL.md` as project knowledge / context — or paste its body into the Project, Custom GPT, or Gem instructions — so the assistant can generate exact `i18n-forge` commands, config edits, and troubleshooting steps tailored to your codebase.

### Try Asking Your AI

Once imported, try prompts like:
- *"Check my `i18n-forge` setup with `doctor`, then preview extracting strings from `src/components/`."*
- *"Add Arabic (`ar`) translations with `i18n-forge`, inspect the dry-run diff, and review any placeholder warnings."*
- *"Find and prune stale translation keys offline without modifying anything until I approve the preview."*

---

## Project Structure

```text
i18n-forge/
├── .github/workflows/ci.yml      # Node 20 & 22 CI (typecheck, test, build, CLI check)
├── skills/
│   └── i18n-forge/
│       └── SKILL.md              # Self-contained AI Agent Skill definition
├── src/
│   ├── cli.ts                    # Commander CLI entry point
│   ├── config.ts                 # Defaults, schema validation & precedence resolution
│   ├── commands/
│   │   ├── doctor.ts             # Provider health check & 1-key smoke translation
│   │   └── init.ts               # Config file scaffolding
│   ├── extractor/
│   │   ├── ast-extractor.ts      # ts-morph AST scanner & code transformer
│   │   └── key-generator.ts      # Deterministic namespace key generator
│   ├── providers/
│   │   ├── gemini.ts             # Gemini REST provider
│   │   ├── openai.ts             # OpenAI-compatible REST provider
│   │   ├── ollama.ts             # Ollama local REST provider
│   │   ├── prompt.ts             # Strict JSON translation prompt builder
│   │   ├── index.ts              # Provider factory
│   │   └── types.ts              # Provider interface
│   ├── translator/
│   │   ├── translator.ts         # Incremental batch translation & placeholder validation
│   │   └── prune.ts              # Stale key cleanup
│   └── utils/
│       ├── env.ts                # Zero-dependency .env parser & loader
│       └── json.ts               # Nested <-> flat JSON helpers
└── tests/
    ├── config-and-env.test.ts
    ├── doctor.test.ts
    ├── extract.test.ts
    ├── init-and-prune.test.ts
    ├── interpolation-and-ts.test.ts
    ├── translator.test.ts
    └── fixtures/
```

---

## Development

```sh
npm test              # Run Vitest unit & fixture test suites
npm run typecheck     # Strict TypeScript check (tsc --noEmit)
npm run build         # Compile ESM output to dist/
npm pack --dry-run    # Inspect published tarball contents
```

> **Note for dynamic language switching:** Module-level `.ts` schemas (e.g., `export const schema = z.object(...)`) call `t(...)` at import time. If your app switches languages at runtime without reloading, wrap those schemas in a factory function `() => z.object(...)`.

---

## Roadmap

- [x] AST extraction for JSX text &amp; allowlisted UI attributes
- [x] Template literal interpolation (`` `Hello, ${name}!` `` → `t('key', { name })`)
- [x] Non-JSX `.ts` extraction (toasts, dialogs, Zod/Yup/Valibot validation messages)
- [x] Incremental batch translation (Gemini, OpenAI-compatible, Ollama) with `--force` &amp; `--dry-run`
- [x] `i18n-forge.config.json` validation &amp; zero-dependency `.env` loading
- [x] `init` command &amp; `--prune` stale key cleanup
- [x] `doctor` provider health check command
- [x] Vitest unit/fixture suites &amp; GitHub Actions CI (Node 20 &amp; 22)
- [x] Interpolation `{{placeholder}}` preservation validation during translation
- [x] Skip blank `KEY=` lines in `.env` &amp; offline `prune` without requiring an API key

---

## Contributing

Contributions, bug reports, and feature ideas are welcome.

1. **Open an issue first** for larger features or AST behavior changes so we can align on the approach.
2. **Fork &amp; create a branch** from `main`:
   ```sh
   git checkout -b feat/your-feature-name
   ```
3. **Make your changes** and add or update Vitest coverage under `tests/` (fixtures live in `tests/fixtures/`).
4. **Run the same checks as CI** before opening a PR:
   ```sh
   npm test
   npm run typecheck
   npm run build
   ```
5. **Commit with a clear message** (e.g., `feat:`, `fix:`, `docs:`, `test:`) and open a Pull Request against `main`.

Found a bug or an edge case the extractor missed? [Open an issue](https://github.com/Yossof0/i18n-forge/issues) with a minimal `.ts`/`.tsx` snippet showing the input and expected output.

---

## License

This project is open-source and released under the **[MIT License](./LICENSE)**.

You are free to use, copy, modify, merge, publish, distribute, sublicense, and sell copies of the software — including in commercial projects — as long as the original copyright notice and permission notice remain included. Software is provided **"as is"**, without warranty of any kind.

> **Copyright © 2026 [Youssef Abdelwahed](https://github.com/Yossof0)**  
> See the full text in [`LICENSE`](./LICENSE).

---

## ⭐ Support `i18n-forge`

If `i18n-forge` saved you from hunting down hardcoded strings or translating JSON files by hand, a quick **star on GitHub** goes a long way:

- 🚀 **Boosts discoverability** — helps more TypeScript &amp; React devs find an open-source alternative to paid localization tools
- 📌 **Easy bookmark** — keep tabs on future releases, new providers, and AST improvements
- 💡 **Fuels development** — directly motivates faster bug fixes, sharper AST rules, and new features
- 🤝 **Grows the community** — share it with a teammate who still maintains locale JSON files manually

<div align="center">
  <br />
  <a href="https://github.com/Yossof0/i18n-forge">
    <img src="https://img.shields.io/github/stars/Yossof0/i18n-forge?style=for-the-badge&logo=github&logoColor=white&label=Star%20on%20GitHub&color=eab308&labelColor=0f172a" alt="Star i18n-forge on GitHub" />
  </a>
  &nbsp;&nbsp;
  <a href="https://github.com/Yossof0/i18n-forge/issues">
    <img src="https://img.shields.io/badge/Share%20Feedback-Open%20an%20Issue-38bdf8?style=for-the-badge&logo=github&logoColor=white&labelColor=0f172a" alt="Open an Issue" />
  </a>
  <br /><br />
  <p>Made with ❤️ by <strong><a href="https://github.com/Yossof0">Youssef Abdelwahed</a></strong> (@Yossof0)</p>
  <p><sub>⭐ Like it? Star it. &nbsp;·&nbsp; 🛠️ Need a feature? Open an issue. &nbsp;·&nbsp; 🔀 Found an edge case? PRs are always welcome!</sub></p>
</div>