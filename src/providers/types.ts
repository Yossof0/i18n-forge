import type { FlatDict } from '../utils/json.js';

export interface TranslationRequest {
  sourceLocale: string;
  targetLocale: string;
  entries: FlatDict;
}

export interface TranslationProvider {
  readonly name: string;
  translateBatch(req: TranslationRequest): Promise<FlatDict>;
}