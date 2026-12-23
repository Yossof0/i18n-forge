import type { TranslationRequest } from './types.js';

export function buildTranslationPrompt(req: TranslationRequest): string {
  return [
    `You are a senior software localization engineer.`,
    `Translate the JSON values from "${req.sourceLocale}" to "${req.targetLocale}".`,
    `Strict rules:`,
    `1. Return ONLY a valid JSON object with the exact same keys as the input.`,
    `2. Do NOT translate keys, placeholders (like {{name}}, {0}, %s), or HTML/JSX tags.`,
    `3. Match natural UI copy conventions for "${req.targetLocale}" (concise labels, buttons, tooltips).`,
    `4. Do not wrap the response in markdown code fences.`,
    ``,
    `Input JSON:`,
    JSON.stringify(req.entries, null, 2),
  ].join('\n');
}

export function parseJsonResponse(raw: string): Record<string, string> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('LLM did not return a JSON object');
  }
  return parsed as Record<string, string>;
}