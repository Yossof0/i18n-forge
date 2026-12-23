import { buildTranslationPrompt, parseJsonResponse } from './prompt.js';
import type { TranslationProvider, TranslationRequest } from './types.js';

export class OpenAIProvider implements TranslationProvider {
  readonly name = 'openai';

  constructor(
    private apiKey: string,
    private model = 'gpt-4o-mini',
    private baseUrl = 'https://api.openai.com/v1'
  ) {}

  async translateBatch(req: TranslationRequest) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You output strictly valid JSON objects for i18n.' },
          { role: 'user', content: buildTranslationPrompt(req) },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenAI API error (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('OpenAI returned an empty response');
    return parseJsonResponse(text);
  }
}