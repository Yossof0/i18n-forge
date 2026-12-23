import fs from "node:fs/promises";
import path from "node:path";

export interface EnvLoadResult {
  loaded: boolean;
  path?: string;
  /** Keys newly added to process.env (never includes secret values) */
  loadedKeys: string[];
  /** Keys present in the file that were skipped because process.env already defined them */
  skippedKeys: string[];
}

function parseDoubleQuoted(raw: string): string {
  let out = "";
  for (let i = 1; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[++i];
      if (next === "n") out += "\n";
      else if (next === "r") out += "\r";
      else if (next === "t") out += "\t";
      else out += next;
      continue;
    }
    if (ch === '"') break;
    out += ch;
  }
  return out;
}

function parseSingleQuoted(raw: string): string {
  const end = raw.indexOf("'", 1);
  return end === -1 ? raw.slice(1) : raw.slice(1, end);
}

export function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const line = trimmed.replace(/^export\s+/, "");
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    const rawVal = line.slice(eqIndex + 1).trim();
    let value: string;

    if (rawVal.startsWith('"')) {
      value = parseDoubleQuoted(rawVal);
    } else if (rawVal.startsWith("'")) {
      value = parseSingleQuoted(rawVal);
    } else {
      value = rawVal.replace(/\s+#.*$/, "").trim();
    }

    if (value === "") continue;

    result[key] = value;
  }

  return result;
}


export async function loadEnvFile(
  explicitPath?: string,
  cwd = process.cwd()
): Promise<EnvLoadResult> {
  const targetPath = path.resolve(cwd, explicitPath ?? ".env");

  let content: string;
  try {
    content = await fs.readFile(targetPath, "utf-8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT" && !explicitPath) {
      return { loaded: false, loadedKeys: [], skippedKeys: [] };
    }
    if (code === "ENOENT") {
      throw new Error(`Env file not found: ${targetPath}`);
    }
    throw new Error(
      `Failed to read env file ${targetPath}: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  const parsed = parseEnvContent(content);
  const loadedKeys: string[] = [];
  const skippedKeys: string[] = [];

  for (const [key, value] of Object.entries(parsed)) {
    if (key in process.env) {
      skippedKeys.push(key);
    } else {
      process.env[key] = value;
      loadedKeys.push(key);
    }
  }

  return { loaded: true, path: targetPath, loadedKeys, skippedKeys };
}