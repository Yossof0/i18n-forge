import fs from 'node:fs/promises';
import path from 'node:path';

export type FlatDict = Record<string, string>;

export async function readFlatJson(filePath: string): Promise<FlatDict> {
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return flattenObject(JSON.parse(raw));
  } catch {
    return {};
  }
}

export async function writeNestedJson(filePath: string, flat: FlatDict): Promise<void> {
  const sorted: FlatDict = {};
  for (const key of Object.keys(flat).sort()) {
    sorted[key] = flat[key];
  }
  const nested = unflattenObject(sorted);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(nested, null, 2) + '\n', 'utf-8');
}

export function flattenObject(obj: Record<string, unknown>, prefix = ''): FlatDict {
  const result: FlatDict = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenObject(value as Record<string, unknown>, fullKey));
    } else if (typeof value === 'string') {
      result[fullKey] = value;
    }
  }
  return result;
}

export function unflattenObject(flat: FlatDict): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.');
    let current = result;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!current[part] || typeof current[part] !== 'object') {
        current[part] = {};
      }
      current = current[part] as Record<string, unknown>;
    }
    current[parts[parts.length - 1]] = value;
  }
  return result;
}