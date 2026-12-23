import type { ProviderName } from '../config.js';
import { GeminiProvider } from './gemini.js';
import { OllamaProvider } from './ollama.js';
import { OpenAIProvider } from './openai.js';
import type { TranslationProvider } from './types.js';

export interface ProviderOptions {
  provider: ProviderName;
  model?: string;
  baseUrl?: string;
}

export function createProvider(opts: ProviderOptions): TranslationProvider {
  switch (opts.provider) {
    case 'gemini': {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) throw new Error('Missing GEMINI_API_KEY environment variable');
      return new GeminiProvider(apiKey, opts.model);
    }
    case 'openai': {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('Missing OPENAI_API_KEY environment variable');
      return new OpenAIProvider(apiKey, opts.model, opts.baseUrl);
    }
    case 'ollama':
      return new OllamaProvider(opts.model, opts.baseUrl ?? process.env.OLLAMA_HOST);
  }
}