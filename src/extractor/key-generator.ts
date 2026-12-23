import path from 'node:path';
import type { FlatDict } from '../utils/json.js';

export class KeyGenerator {
  private existing: FlatDict;
  private reverseLookup = new Map<string, string>(); // "namespace::text" -> key

  constructor(existingKeys: FlatDict) {
    this.existing = { ...existingKeys };
    for (const [key, value] of Object.entries(existingKeys)) {
      const ns = key.includes('.') ? key.split('.')[0] : 'common';
      this.reverseLookup.set(`${ns}::${value}`, key);
    }
  }

  getAll(): FlatDict {
    return this.existing;
  }

  getOrCreateKey(filePath: string, text: string): string {
    const namespace = this.fileToNamespace(filePath);
    const lookupId = `${namespace}::${text}`;

    const reused = this.reverseLookup.get(lookupId);
    if (reused) return reused;

    const slug = this.slugify(text);
    const baseKey = `${namespace}.${slug}`;

    let candidate = baseKey;
    let counter = 2;
    while (candidate in this.existing && this.existing[candidate] !== text) {
      candidate = `${baseKey}_${counter++}`;
    }

    this.existing[candidate] = text;
    this.reverseLookup.set(lookupId, candidate);
    return candidate;
  }

  private fileToNamespace(filePath: string): string {
    const base = path.basename(filePath, path.extname(filePath));
    return base
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_|_$/g, '') || 'common';
  }

  private slugify(text: string): string {
    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 5);
    return words.join('_') || 'text';
  }
}