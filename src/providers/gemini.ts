import { buildTranslationPrompt, parseJsonResponse } from "./prompt.js";
import type { TranslationProvider, TranslationRequest } from "./types.js";

export class GeminiProvider implements TranslationProvider {
  readonly name = "gemini";

  constructor(
    private apiKey: string,
    private model = "gemini-3.5-flash-lite"
  ) {}

  async translateBatch(req: TranslationRequest) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": this.apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildTranslationPrompt(req) }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini API error (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini returned an empty response");
    return parseJsonResponse(text);
  }
}
