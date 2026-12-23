import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/config.js";
import { extractStrings } from "../src/extractor/ast-extractor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, "fixtures");

/** Normalizes line endings, indentation, and blank lines so ts-morph spacing quirks do not flake assertions. */
function normalizeCode(code: string): string {
  return code
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function toPosixGlob(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

const FIXTURES = [
  { name: "login-card", file: "LoginCard.tsx" },
  { name: "concise-arrow", file: "ProfileBadge.tsx" },
  { name: "skip-non-ui", file: "NonTranslatable.tsx" },
  { name: "existing-import", file: "ExistingPanel.tsx" },
];

describe("extractStrings AST fixture tests", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-test-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it.each(FIXTURES)("transforms fixture $name ($file)", async ({ name, file }) => {
    const fixtureDir = path.join(FIXTURES_DIR, name);
    const inputPath = path.join(tempDir, file);

    await fs.copyFile(path.join(fixtureDir, file), inputPath);

    const expectedCode = await fs.readFile(path.join(fixtureDir, "expected.tsx"), "utf-8");
    const expectedDict = JSON.parse(
      await fs.readFile(path.join(fixtureDir, "expected.json"), "utf-8")
    ) as Record<string, string>;

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(inputPath)], dryRun: false },
      {}
    );

    const actualCode = await fs.readFile(inputPath, "utf-8");

    expect(report.modifiedFiles).toHaveLength(1);
    expect(report.dictionary).toEqual(expectedDict);
    expect(normalizeCode(actualCode)).toBe(normalizeCode(expectedCode));
  });

  it("handles key collisions, reuses identical copy, and is idempotent on re-run", async () => {
    const filePath = path.join(tempDir, "SaveBar.tsx");
    await fs.writeFile(
      filePath,
      [
        "export function SaveBar() {",
        "  return (",
        "    <div>",
        "      <button>Save changes!</button>",
        "      <button>Save changes?</button>",
        "      <button>Save changes!</button>",
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      "utf-8"
    );

    const first = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      {}
    );

    expect(first.dictionary).toEqual({
      "save_bar.save_changes": "Save changes!",
      "save_bar.save_changes_2": "Save changes?",
    });
    expect(first.extracted.map((e) => e.key)).toEqual([
      "save_bar.save_changes",
      "save_bar.save_changes_2",
      "save_bar.save_changes",
    ]);

    const second = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      first.dictionary
    );

    expect(second.extracted).toHaveLength(0);
    expect(second.modifiedFiles).toHaveLength(0);
  });

  it("reuses pre-existing dictionary keys in the same namespace", async () => {
    const filePath = path.join(tempDir, "ReuseDemo.tsx");
    await fs.writeFile(
      filePath,
      "export function ReuseDemo() { return <button>Submit</button>; }\n",
      "utf-8"
    );

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      { "reuse_demo.submit": "Submit" }
    );

    expect(report.extracted.map((e) => e.key)).toEqual(["reuse_demo.submit"]);
    expect(report.dictionary).toEqual({ "reuse_demo.submit": "Submit" });
  });

  it("does not modify files when dryRun is true", async () => {
    const srcPath = path.join(FIXTURES_DIR, "login-card", "LoginCard.tsx");
    const targetPath = path.join(tempDir, "LoginCard.tsx");
    const original = await fs.readFile(srcPath, "utf-8");
    await fs.writeFile(targetPath, original, "utf-8");

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(targetPath)], dryRun: true },
      {}
    );

    const afterRun = await fs.readFile(targetPath, "utf-8");
    expect(report.extracted).toHaveLength(3);
    expect(report.modifiedFiles).toHaveLength(1);
    expect(afterRun).toBe(original);
  });

  it("respects custom i18nImportFrom and avoids duplicating useTranslation", async () => {
    const filePath = path.join(tempDir, "AlreadyHooked.tsx");
    await fs.writeFile(
      filePath,
      [
        'import { useTranslation } from "@/lib/i18n";',
        "",
        "export function AlreadyHooked() {",
        "  const { t } = useTranslation();",
        "  return (",
        "    <div>",
        "      <span>{t('already_hooked.saved')}</span>",
        "      <button>Delete item</button>",
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      "utf-8"
    );

    await extractStrings(
      {
        ...DEFAULT_CONFIG,
        include: [toPosixGlob(filePath)],
        i18nImportFrom: "@/lib/i18n",
        dryRun: false,
      },
      {}
    );

    const updated = await fs.readFile(filePath, "utf-8");
    expect(updated).toContain('t(\'already_hooked.delete_item\')');
    expect(updated.match(/useTranslation\(/g)).toHaveLength(1);
    expect(updated.match(/from "@\/lib\/i18n"/g)).toHaveLength(1);
  });
});