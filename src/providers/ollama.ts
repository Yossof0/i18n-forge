import { buildTranslationPrompt, parseJsonResponse } from './prompt.js';
import type { TranslationProvider, TranslationRequest } from './types.js';

export class OllamaProvider implements TranslationProvider {
  readonly name = 'ollama';

  constructor(
    private model = 'llama3.1',
    private baseUrl = 'http://localhost:11434'
  ) {}

  async translateBatch(req: TranslationRequest) {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        format: 'json',
        options: { temperature: 0.2 },
        messages: [{ role: 'user', content: buildTranslationPrompt(req) }],
      }),
    });

    if (!res.ok) {
      throw new Error(`Ollama API error (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const text = data.message?.content;
    if (!text) throw new Error('Ollama returned an empty response');
    return parseJsonResponse(text);
  }
}