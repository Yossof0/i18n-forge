import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/config.js";
import { extractStrings } from "../src/extractor/ast-extractor.js";

function toPosixGlob(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

describe("template literal interpolation", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-interp-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("extracts JSX template literals, attributes, collisions, duplicates, and complex expressions", async () => {
    const filePath = path.join(tempDir, "Greeting.tsx");
    await fs.writeFile(
      filePath,
      [
        "export function Greeting({ name, user, guest, amount, entity, item, formatPrice }: any) {",
        "  return (",
        "    <section>",
        "      <p>{`Hello, ${name}!`}</p>",
        "      <h1>{`Welcome back, ${user.name}!`}</h1>",
        "      <p>{`${user.name} invited ${guest.name}`}</p>",
        "      <p>{`${name} sent ${name} a note`}</p>",
        "      <p>{`Total: ${formatPrice(amount)}`}</p>",
        "      <input placeholder={`Search ${entity}...`} />",
        "      <button aria-label={`Delete ${item.name}`}>{`Saved`}</button>",
        "      <span title={`Online`} />",
        "    </section>",
        "  );",
        "}",
      ].join("\n"),
      "utf-8"
    );

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      {}
    );

    const updated = await fs.readFile(filePath, "utf-8");

    expect(updated).toContain('import { useTranslation } from "react-i18next";');
    expect(updated).toContain("const { t } = useTranslation();");
    expect(updated).toContain("{t('greeting.hello_name', { name })}");
    expect(updated).toContain("{t('greeting.welcome_back_name', { name: user.name })}");
    expect(updated).toContain(
      "{t('greeting.name_invited_name2', { name: user.name, name_2: guest.name })}"
    );
    expect(updated).toContain("{t('greeting.name_sent_name_a_note', { name })}");
    expect(updated).toContain("{t('greeting.total_value', { value: formatPrice(amount) })}");
    expect(updated).toContain("placeholder={t('greeting.search_entity', { entity })}");
    expect(updated).toContain("aria-label={t('greeting.delete_name', { name: item.name })}");
    expect(updated).toContain("{t('greeting.saved')}");
    expect(updated).toContain("title={t('greeting.online')}");

    expect(report.dictionary).toEqual({
      "greeting.hello_name": "Hello, {{name}}!",
      "greeting.welcome_back_name": "Welcome back, {{name}}!",
      "greeting.name_invited_name2": "{{name}} invited {{name_2}}",
      "greeting.name_sent_name_a_note": "{{name}} sent {{name}} a note",
      "greeting.total_value": "Total: {{value}}",
      "greeting.search_entity": "Search {{entity}}...",
      "greeting.delete_name": "Delete {{name}}",
      "greeting.saved": "Saved",
      "greeting.online": "Online",
    });
  });

  it("skips non-UI template literals, URLs, paths, and tagged templates", async () => {
    const filePath = path.join(tempDir, "SkipTemplates.tsx");
    await fs.writeFile(
      filePath,
      [
        "declare const css: (s: TemplateStringsArray, ...v: unknown[]) => string;",
        "export function SkipTemplates({ id, first, last, count, size, color }: any) {",
        "  const url = `https://api.example.com/users/${id}`;",
        "  const style = css`color: ${color};`;",
        "  return (",
        "    <div className={`btn-${size}`} data-url={url} data-style={style}>",
        "      <span>{`https://example.com/${id}`}</span>",
        "      <span>{`${first} ${last}`}</span>",
        "      <span>{`${count}%`}</span>",
        "    </div>",
        "  );",
        "}",
      ].join("\n"),
      "utf-8"
    );

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      {}
    );

    expect(report.extracted).toHaveLength(0);
    expect(report.modifiedFiles).toHaveLength(0);
  });
});

describe("non-JSX .ts extraction", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "i18n-forge-ts-"));
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("extracts toast and dialog calls using standalone i18next t() import", async () => {
    const filePath = path.join(tempDir, "notify.ts");
    await fs.writeFile(
      filePath,
      [
        "declare const toast: any;",
        "export function notifyAll(remaining: number, save: () => Promise<any>) {",
        '  toast("Changes saved");',
        '  toast.success("Profile updated");',
        '  toast.error("Failed to delete item", { id: "del-err", description: "Please try again later" });',
        "  toast.warning(`Only ${remaining} attempts left`);",
        "  toast.promise(save(), {",
        '    loading: "Saving changes...",',
        "    success: (data: any) => `Saved ${data.name}!`,",
        '    error: "Failed to save changes",',
        "  });",
        '  toast.dismiss("del-err");',
        '  window.alert("Session expired");',
        '  confirm("Delete this project?");',
        "}",
      ].join("\n"),
      "utf-8"
    );

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      {}
    );

    const updated = await fs.readFile(filePath, "utf-8");

    expect(updated).toContain('import { t } from "i18next";');
    expect(updated).not.toContain("useTranslation");
    expect(updated).toContain("toast(t('notify.changes_saved'))");
    expect(updated).toContain("toast.success(t('notify.profile_updated'))");
    expect(updated).toContain(
      "toast.error(t('notify.failed_to_delete_item'), { id: \"del-err\", description: t('notify.please_try_again_later') })"
    );
    expect(updated).toContain(
      "toast.warning(t('notify.only_remaining_attempts_left', { remaining }))"
    );
    expect(updated).toContain("loading: t('notify.saving_changes')");
    expect(updated).toContain("success: (data: any) => t('notify.saved_name', { name: data.name })");
    expect(updated).toContain("error: t('notify.failed_to_save_changes')");
    expect(updated).toContain('toast.dismiss("del-err")');
    expect(updated).toContain("window.alert(t('notify.session_expired'))");
    expect(updated).toContain("confirm(t('notify.delete_this_project'))");

    // Re-running is idempotent
    const second = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      report.dictionary
    );
    expect(second.extracted).toHaveLength(0);
    expect(second.modifiedFiles).toHaveLength(0);
  });

  it("extracts Zod/Yup validation messages without touching prefixes, logs, or errors", async () => {
    const filePath = path.join(tempDir, "authSchema.ts");
    await fs.writeFile(
      filePath,
      [
        "declare const z: any;",
        "declare const yup: any;",
        "declare const logger: any;",
        "export const minLen = 8;",
        "export const authSchema = z.object({",
        "  email: z",
        '    .string({ required_error: "Email is required", invalid_type_error: "Email must be text" })',
        '    .email("Invalid email address"),',
        "  password: z",
        "    .string()",
        "    .min(minLen, `Must be at least ${minLen} characters`)",
        '    .startsWith("https://", "Must start with https://"),',
        '  nick: z.string({ error: "Name is required" }).min(2, { message: "Too short" }),',
        '  confirm: z.string().refine((v: string) => v.length > 0, "Passwords do not match"),',
        "  alt: yup.string().required(\"Field is required\"),",
        "  custom: z.string().superRefine((_v: string, ctx: any) => {",
        '    ctx.addIssue({ code: "custom", message: "Invalid code" });',
        "  }),",
        "});",
        "export function ignoreNonUi(arr: string[], str: string) {",
        '  console.log("Debug log message");',
        '  logger.error("Internal server error");',
        '  const hasAdmin = arr.includes("admin");',
        '  const ok = str.startsWith("Hello");',
        '  const code = { error: "ERR_INVALID_TOKEN" };',
        '  if (!hasAdmin && !ok && code.error) throw new Error("Internal failure");',
        "}",
      ].join("\n"),
      "utf-8"
    );

    const report = await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(filePath)], dryRun: false },
      {}
    );

    const updated = await fs.readFile(filePath, "utf-8");

    expect(updated).toContain('import { t } from "i18next";');
    expect(updated).not.toContain("useTranslation");
    expect(updated).toContain('startsWith("https://", t(\'auth_schema.must_start_with_https\'))');
    expect(updated).toContain(
        "min(minLen, t('auth_schema.must_be_at_least_minlen', { minLen }))"
    );
    expect(updated).toContain('console.log("Debug log message")');
    expect(updated).toContain('logger.error("Internal server error")');
    expect(updated).toContain('arr.includes("admin")');
    expect(updated).toContain('str.startsWith("Hello")');
    expect(updated).toContain('{ error: "ERR_INVALID_TOKEN" }');
    expect(updated).toContain('throw new Error("Internal failure")');

    expect(report.dictionary).toEqual({
      "auth_schema.email_is_required": "Email is required",
      "auth_schema.email_must_be_text": "Email must be text",
      "auth_schema.invalid_email_address": "Invalid email address",
      "auth_schema.must_be_at_least_minlen": "Must be at least {{minLen}} characters",
      "auth_schema.must_start_with_https": "Must start with https://",
      "auth_schema.name_is_required": "Name is required",
      "auth_schema.too_short": "Too short",
      "auth_schema.passwords_do_not_match": "Passwords do not match",
      "auth_schema.field_is_required": "Field is required",
      "auth_schema.invalid_code": "Invalid code",
    });
  });

  it("handles existing i18next imports, custom i18nTImportFrom, and mixed .tsx files", async () => {
    const existingPath = path.join(tempDir, "withDefault.ts");
    await fs.writeFile(
      existingPath,
      [
        'import i18n from "i18next";',
        "declare const toast: any;",
        "export const ping = () => {",
        "  void i18n;",
        '  toast.info("Connected");',
        "};",
      ].join("\n"),
      "utf-8"
    );

    await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(existingPath)], dryRun: false },
      {}
    );
    const withDefaultOut = await fs.readFile(existingPath, "utf-8");
    expect(withDefaultOut).toContain('import i18n, { t } from "i18next";');

    const customPath = path.join(tempDir, "customImport.ts");
    await fs.writeFile(
      customPath,
      [
        'import { t } from "@/lib/i18n";',
        "declare const toast: any;",
        'export const warn = () => toast.warning("Careful");',
      ].join("\n"),
      "utf-8"
    );
    await extractStrings(
      {
        ...DEFAULT_CONFIG,
        include: [toPosixGlob(customPath)],
        i18nTImportFrom: "@/lib/i18n",
        dryRun: false,
      },
      {}
    );
    const customOut = await fs.readFile(customPath, "utf-8");
    expect(customOut.match(/from "@\/lib\/i18n"/g)).toHaveLength(1);
    expect(customOut).not.toContain('from "i18next"');

    // Mixed .tsx file: top-level schema uses imported `t`, component uses `useTranslation()`
    const mixedPath = path.join(tempDir, "ProfileForm.tsx");
    await fs.writeFile(
      mixedPath,
      [
        "declare const z: any;",
        "declare const toast: any;",
        'export const schema = z.object({ name: z.string().min(2, "Too short") });',
        "export function ProfileForm() {",
        '  const onSave = () => toast.success("Saved profile");',
        "  return <button onClick={onSave}>Save</button>;",
        "}",
      ].join("\n"),
      "utf-8"
    );

    await extractStrings(
      { ...DEFAULT_CONFIG, include: [toPosixGlob(mixedPath)], dryRun: false },
      {}
    );
    const mixedOut = await fs.readFile(mixedPath, "utf-8");
    expect(mixedOut).toContain('import { useTranslation } from "react-i18next";');
    expect(mixedOut).toContain('import { t } from "i18next";');
    expect(mixedOut).toContain("const { t } = useTranslation();");
    expect(mixedOut).toContain("t('profile_form.too_short')");
    expect(mixedOut).toContain("toast.success(t('profile_form.saved_profile'))");
    expect(mixedOut).toContain("{t('profile_form.save')}");
  });
});