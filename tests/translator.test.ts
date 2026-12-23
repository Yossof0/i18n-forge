a" | undefined'.

177     provider: rawOpts.provider,
        ~~~~~~~~

  src/config.ts:34:3
    34   provider?: ProviderName;
         ~~~~~~~~
    The expected type comes from property 'provider' which is declaredhere on type 'ForgeFileConfig & { provider?: string | undefined; }'


Found 1 error in src/cli.ts:177

󰪢 3s 󰉋 → .../i18n-forge 󰜥 󰘬 main 
    export function resolveConfig(
          fileConfig: ForgeFileConfig,
          cliOverrides: Omit<ForgeFileConfig, "provider"> & { provider?: string }
      ): ResolvedConfig {demo/
fish: Unexpected end of string, incomplete parameter expansion
): ResolvedConfig {
                  ^
󰪢 3s 󰉋 → .../i18n-forge 󰜥 󰘬 main 
    npm test; and npm run typecheck; and npm run build
npm notice run i18n-forge@1.0.0 test
npm notice run vitest run

 RUN  v5.1.2 /home/joe/Projects/i18n-forge


 ❯ tests/config-and-env.test.ts 0/7
 ✓ tests/config-and-env.test.ts (7 tests) 28ms
 ✓ tests/init-and-prune.test.ts (11 tests) 56ms
 ✓ tests/extract.test.ts (8 tests) 179ms
 ✓ tests/interpolation-and-ts.test.ts (5 tests) 233ms

 Test Files  4 passed (4)
      Tests  31 passed (31)
   Start at  11:18:04
   Duration  814ms (import 51%, tests 35%, transform 12%, worker 2%)

npm notice run i18n-forge@1.0.0 typecheck
npm notice run tsc --noEmit
npm notice run i18n-forge@1.0.0 build
npm notice run tsc
󰪢 4s 󰉋 → .../i18n-forge 󰜥 󰘬 main 
    git status

      git add src/commands/init.ts src/translator/prune.ts src/config.ts src/cli.ts tests/init-and-prune.test.ts
      git commit -m "feat: add init command and --prune flag for stale locale keys"
      git push
On branch main
Your branch is up to date with 'origin/main'.

Changes not staged for commit:
  (use "git add <file>..." to update what will be committed)
  (use "git restore <file>..." to discard changes in working directory)
        modified:   src/cli.ts
        modified:   src/config.ts

Untracked files:
  (use "git add <file>..." to include in what will be committed)
        src/commands/
        src/translator/prune.ts
        tests/init-and-prune.test.ts

no changes added to commit (use "git add" and/or "git commit -a")
[main 8166fa6] feat: add init command and --prune flag for stale locale keys
 5 files changed, 640 insertions(+), 1 deletion(-)
 create mode 100644 src/commands/init.ts
 create mode 100644 src/translator/prune.ts
 create mode 100644 tests/init-and-prune.test.ts
Enumerating objects: 17, done.
Counting objects: 100% (17/17), done.
Delta compression using up to 8 threads
Compressing objects: 100% (10/10), done.
Writing objects: 100% (11/11), 6.24 KiB | 6.24 MiB/s, done.
Total 11 (delta 4), reused 0 (delta 0), pack-reused 0 (from 0)
remote: Resolving deltas: 100% (4/4), completed with 4 local objects.
To https://github.com/Yossof0/i18n-forge
   6df2d4a..8166fa6  main -> main
󰪢 2s 󰉋 → .../i18n-forge 󰜥 󰘬 main 
    set TMP_DIR (mktemp -d)

      # --- Test `init` ---
      # 1. Dry-run preview (should not create the file)
      node dist/cli.js init --config $TMP_DIR/i18n-forge.config.json --dry-run

      # 2. Create default config
      node dist/cli.js init --config $TMP_DIR/i18n-forge.config.json

      # 3. Verify overwrite protection (expected: "already exists" error)
      node dist/cli.js init --config $TMP_DIR/i18n-forge.config.json

      # 4. Overwrite with --force and custom flags
      node dist/cli.js init --config $TMP_DIR/i18n-forge.config.json --provider ollama --targets de ja --force
      cat $TMP_DIR/i18n-forge.config.json

      # --- Test `translate --prune` ---
      mkdir -p $TMP_DIR/locales
      printf '{\n  "common": { "save": "Save" }\n}\n' > $TMP_DIR/locales/en.json
      printf '{\n  "common": { "save": "Guardar", "old_label": "Viejo" },\n  "legacy": { "banner": "Obsoleto" }\n}\n' > $TMP_DIR/locales/es.json

      # 5. Preview stale key removal (es.json stays unchanged)
      node dist/cli.js translate --locales-dir $TMP_DIR/locales --source en --targets es --prune --dry-run

      # 6. Apply prune — only common.save should remain and the empty legacy object disappears
      node dist/cli.js translate --locales-dir $TMP_DIR/locales --source en --targets es --prune
      cat $TMP_DIR/locales/es.json

      # Clean up temp files
      rm -rf $TMP_DIR
[dry-run] Would create /tmp/tmp.Hcy14V3cz6/i18n-forge.config.json:
{
  "include": [
    "src/**/*.{ts,tsx}",
    "!**/*.test.{ts,tsx}",
    "!**/*.spec.{ts,tsx}"
  ],
  "localesDir": "src/locales",
  "sourceLocale": "en",
  "targets": [
    "es",
    "fr"
  ],
  "provider": "gemini",
  "batchSize": 40,
  "i18nImportFrom": "react-i18next",
  "i18nTImportFrom": "i18next"
}
✓ Created /tmp/tmp.Hcy14V3cz6/i18n-forge.config.json

Next steps:
  1. Add GEMINI_API_KEY=... to .env (or export it in your shell)
  2. Run: i18n-forge run --dry-run
Error: Config file already exists: /tmp/tmp.Hcy14V3cz6/i18n-forge.config.json. Pass --force to overwrite.
✓ Overwrote /tmp/tmp.Hcy14V3cz6/i18n-forge.config.json

Next steps:
  1. Make sure Ollama is running locally (no API key required)
  2. Run: i18n-forge run --dry-run
{
  "include": [
    "src/**/*.{ts,tsx}",
    "!**/*.test.{ts,tsx}",
    "!**/*.spec.{ts,tsx}"
  ],
  "localesDir": "src/locales",
  "sourceLocale": "en",
  "targets": [
    "de",
    "ja"
  ],
  "provider": "ollama",
  "batchSize": 40,
  "i18nImportFrom": "react-i18next",
  "i18nTImportFrom": "i18next"
}
Loaded env: .env (1 loaded, 0 kept from shell)
Loaded config: i18n-forge.config.json

Translating via gemini -> [es]
[dry-run] es: would translate 0, 1 already up-to-date
[dry-run] es: would prune 2 stale key(s)
    - common.old_label: "Viejo"
    - legacy.banner: "Obsoleto"
Loaded env: .env (1 loaded, 0 kept from shell)
Loaded config: i18n-forge.config.json

Translating via gemini -> [es]
✓ es: 0 translated, 1 already up-to-date
✓ es: pruned 2 stale key(s)
    - common.old_label: "Viejo"
    - legacy.banner: "Obsoleto"
{
  "common": {
    "save": "Guardar"
  }
}