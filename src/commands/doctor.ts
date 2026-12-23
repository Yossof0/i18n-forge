import type { ProviderName } from "../config.js";
import { createProvider } from "../providers/index.js";
import type { TranslationProvider } from "../providers/types.js";

export type CheckStatus = "pass" | "fail" | "warn" | "skip";

export interface DoctorCheck {
  name: string;
  status: CheckStatus;
  detail: string;
}

export interface DoctorOptions {
  provider: ProviderName;
  model?: string;
  baseUrl?: string;
  sourceLocale?: string;
  targetLocale?: string;
  skipTranslate?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  createProviderFn?: (opts: {
    provider: ProviderName;
    model?: string;
    baseUrl?: string;
  }) => TranslationProvider;
}

export interface DoctorReport {
  provider: ProviderName;
  checks: DoctorCheck[];
  ok: boolean;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_GEMINI_MODELS_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_OLLAMA_HOST = "http://localhost:11434";
const SAMPLE_KEY = "doctor.ping";
const SAMPLE_TEXT = "Hello";

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function buildOpenAiModelsUrl(baseUrl?: string): string {
  const normalized = (baseUrl ?? DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, "");
  return normalized.endsWith("/v1")
    ? `${normalized}/models`
    : `${normalized}/v1/models`;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<{ status: number; statusText: string; ok: boolean; body: unknown }> {
  const res = await fetchFn(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = undefined;
  }

  return { status: res.status, statusText: res.statusText, ok: res.ok, body };
}

function extractGeminiModelIds(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const models = (body as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  return models
    .map((m) =>
      m && typeof m === "object" && typeof (m as { name?: unknown }).name === "string"
        ? (m as { name: string }).name.replace(/^models\//, "")
        : ""
    )
    .filter(Boolean);
}

function extractOpenAiModelIds(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data
    .map((m) =>
      m && typeof m === "object" && typeof (m as { id?: unknown }).id === "string"
        ? (m as { id: string }).id
        : ""
    )
    .filter(Boolean);
}

function extractOllamaModelIds(body: unknown): string[] {
  if (!body || typeof body !== "object") return [];
  const models = (body as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  return models
    .map((m) =>
      m && typeof m === "object" && typeof (m as { name?: unknown }).name === "string"
        ? (m as { name: string }).name
        : ""
    )
    .filter(Boolean);
}

export async function runDoctor(options: DoctorOptions): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const makeProvider = options.createProviderFn ?? createProvider;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sourceLocale = options.sourceLocale ?? "en";
  const targetLocale = options.targetLocale ?? "es";

  let canTranslate = true;

  if (options.provider === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      checks.push({
        name: "API key",
        status: "fail",
        detail: "GEMINI_API_KEY is missing or empty. Set it in .env or your shell.",
      });
      checks.push({
        name: "Models endpoint",
        status: "skip",
        detail: "Skipped (missing API key)",
      });
      canTranslate = false;
    } else {
      checks.push({
        name: "API key",
        status: "pass",
        detail: `GEMINI_API_KEY is set (${apiKey.length} chars)`,
      });

      try {
        const res = await fetchJsonWithTimeout(
          DEFAULT_GEMINI_MODELS_URL,
          { method: "GET", headers: { "x-goog-api-key": apiKey } },
          fetchFn,
          timeoutMs
        );

        if (!res.ok) {
          checks.push({
            name: "Models endpoint",
            status: "fail",
            detail: `HTTP ${res.status} ${res.statusText} from Gemini models API`,
          });
          canTranslate = false;
        } else {
          const models = extractGeminiModelIds(res.body);
          if (options.model) {
            if (models.includes(options.model)) {
              checks.push({
                name: "Model availability",
                status: "pass",
                detail: `"${options.model}" found (${models.length} models listed)`,
              });
            } else {
              const suggestions = models
                .filter((id) => id.includes("gemini") && id.includes("flash"))
                .slice(0, 3);
              const hint =
                suggestions.length > 0
                  ? ` Available flash models: ${suggestions.join(", ")}`
                  : "";
              checks.push({
                name: "Model availability",
                status: "fail",
                detail: `Configured model "${options.model}" was not found.${hint}`,
              });
              canTranslate = false;
            }
          } else {
            checks.push({
              name: "Models endpoint",
              status: "pass",
              detail: `Reachable (${models.length} models listed)`,
            });
          }
        }
      } catch (err) {
        checks.push({
          name: "Models endpoint",
          status: "fail",
          detail: `Failed to reach Gemini API: ${formatError(err)}`,
        });
        canTranslate = false;
      }
    }
  } else if (options.provider === "openai") {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    const modelsUrl = buildOpenAiModelsUrl(options.baseUrl);

    if (!apiKey) {
      checks.push({
        name: "API key",
        status: "fail",
        detail: "OPENAI_API_KEY is missing or empty. Set it in .env or your shell.",
      });
      checks.push({
        name: "Models endpoint",
        status: "skip",
        detail: "Skipped (missing API key)",
      });
      canTranslate = false;
    } else {
      checks.push({
        name: "API key",
        status: "pass",
        detail: `OPENAI_API_KEY is set (${apiKey.length} chars)`,
      });

      try {
        const res = await fetchJsonWithTimeout(
          modelsUrl,
          { method: "GET", headers: { Authorization: `Bearer ${apiKey}` } },
          fetchFn,
          timeoutMs
        );

        if (!res.ok) {
          checks.push({
            name: "Models endpoint",
            status: "fail",
            detail: `HTTP ${res.status} ${res.statusText} from ${modelsUrl}`,
          });
          canTranslate = false;
        } else {
          const models = extractOpenAiModelIds(res.body);
          if (options.model && models.length > 0 && !models.includes(options.model)) {
            checks.push({
              name: "Model availability",
              status: "warn",
              detail: `"${options.model}" not listed by ${modelsUrl} (${models.length} returned); verifying via live call`,
            });
          } else if (options.model && models.includes(options.model)) {
            checks.push({
              name: "Model availability",
              status: "pass",
              detail: `"${options.model}" found (${models.length} models listed)`,
            });
          } else {
            checks.push({
              name: "Models endpoint",
              status: "pass",
              detail: `Reachable (${models.length} models listed)`,
            });
          }
        }
      } catch (err) {
        checks.push({
          name: "Models endpoint",
          status: "fail",
          detail: `Failed to reach ${modelsUrl}: ${formatError(err)}`,
        });
        canTranslate = false;
      }
    }
  } else {
    const ollamaHost = (
      options.baseUrl ??
      process.env.OLLAMA_HOST ??
      DEFAULT_OLLAMA_HOST
    ).replace(/\/+$/, "");
    const tagsUrl = `${ollamaHost}/api/tags`;

    checks.push({
      name: "API key",
      status: "skip",
      detail: "Not required for Ollama",
    });

    try {
      const res = await fetchJsonWithTimeout(
        tagsUrl,
        { method: "GET" },
        fetchFn,
        timeoutMs
      );

      if (!res.ok) {
        checks.push({
          name: "Ollama reachability",
          status: "fail",
          detail: `HTTP ${res.status} ${res.statusText} from ${tagsUrl}`,
        });
        canTranslate = false;
      } else {
        const models = extractOllamaModelIds(res.body);
        checks.push({
          name: "Ollama reachability",
          status: "pass",
          detail: `Connected to ${ollamaHost} (${models.length} local model(s))`,
        });

        if (models.length === 0) {
          checks.push({
            name: "Model availability",
            status: "fail",
            detail: "No local models installed in Ollama. Run: ollama pull <model>",
          });
          canTranslate = false;
        } else if (options.model) {
          const matched = models.some(
            (id) => id === options.model || id === `${options.model}:latest`
          );
          if (matched) {
            checks.push({
              name: "Model availability",
              status: "pass",
              detail: `"${options.model}" is installed`,
            });
          } else {
            checks.push({
              name: "Model availability",
              status: "fail",
              detail: `Model "${options.model}" not installed. Run: ollama pull ${options.model}`,
            });
            canTranslate = false;
          }
        }
      }
    } catch (err) {
      checks.push({
        name: "Ollama reachability",
        status: "fail",
        detail: `Could not reach ${tagsUrl}: ${formatError(err)}`,
      });
      canTranslate = false;
    }
  }

  if (options.skipTranslate) {
    checks.push({
      name: "Smoke translation",
      status: "skip",
      detail: "Skipped (--skip-translate)",
    });
  } else if (!canTranslate) {
    checks.push({
      name: "Smoke translation",
      status: "skip",
      detail: "Skipped due to earlier failure",
    });
  } else {
    try {
      const provider = makeProvider({
        provider: options.provider,
        model: options.model,
        baseUrl: options.baseUrl,
      });
      // verify method name/params against src/providers/types.ts
      const translated = await provider.translateBatch({
        entries: { [SAMPLE_KEY]: SAMPLE_TEXT },
        sourceLocale,
        targetLocale,
      });
      const output = translated[SAMPLE_KEY];
      if (typeof output === "string" && output.trim().length > 0) {
        checks.push({
          name: "Smoke translation",
          status: "pass",
          detail: `${sourceLocale} -> ${targetLocale}: "${SAMPLE_TEXT}" -> "${output}"`,
        });
      } else {
        checks.push({
          name: "Smoke translation",
          status: "fail",
          detail: `Provider returned an empty or missing translation for "${SAMPLE_KEY}"`,
        });
      }
    } catch (err) {
      checks.push({
        name: "Smoke translation",
        status: "fail",
        detail: `Live translation failed: ${formatError(err)}`,
      });
    }
  }

  return {
    provider: options.provider,
    checks,
    ok: checks.every((c) => c.status !== "fail"),
  };
}