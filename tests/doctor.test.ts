import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDoctor } from "../src/commands/doctor.js";
import type { TranslationProvider } from "../src/providers/types.js";

const ENV_KEYS = ["GEMINI_API_KEY", "OPENAI_API_KEY", "OLLAMA_HOST"] as const;

function jsonResponse(body: unknown, status = 200, statusText = "OK"): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { "content-type": "application/json" },
  });
}

function makeProvider(
  impl: (req: {
    entries: Record<string, string>;
    sourceLocale: string;
    targetLocale: string;
  }) => Promise<Record<string, string>> = async () => ({
    "doctor.ping": "Hola",
  })
): () => TranslationProvider {
  return () => ({
    name: "mock",
    translateBatch: vi.fn(impl),
  });
}

describe("runDoctor", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = {};
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it("fails cleanly without exposing secrets when GEMINI_API_KEY is missing", async () => {
    const fetchFn = vi.fn();
    const report = await runDoctor({
      provider: "gemini",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });

    expect(report.ok).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(report.checks.map((c) => c.status)).toEqual(["fail", "skip", "skip"]);
  });

  it("passes Gemini key, model availability, and smoke translation without leaking key", async () => {
    const secret = "AIzaSy-SUPER-SECRET-TEST-KEY-12345";
    process.env.GEMINI_API_KEY = secret;

    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain("generativelanguage.googleapis.com/v1beta/models");
      expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe(secret);
      return jsonResponse({
        models: [
          { name: "models/gemini-3.5-flash-lite" },
          { name: "models/gemini-2.5-flash" },
        ],
      });
    });

    const report = await runDoctor({
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      sourceLocale: "en",
      targetLocale: "es",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });

    expect(report.ok).toBe(true);
    expect(report.checks.every((c) => c.status === "pass")).toBe(true);
    expect(JSON.stringify(report)).not.toContain(secret);
  });

  it("fails Gemini when configured model is missing and suggests flash alternatives", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchFn = vi.fn(async () =>
      jsonResponse({
        models: [{ name: "models/gemini-3.5-flash-lite" }],
      })
    );

    const report = await runDoctor({
      provider: "gemini",
      model: "gemini-nonexistent",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });

    expect(report.ok).toBe(false);
    const modelCheck = report.checks.find((c) => c.name === "Model availability");
    expect(modelCheck?.status).toBe("fail");
    expect(modelCheck?.detail).toContain("gemini-3.5-flash-lite");
    expect(report.checks.at(-1)?.status).toBe("skip");
  });

  it("normalizes OpenAI custom baseUrl and warns rather than fails on unlisted proxy model", async () => {
    process.env.OPENAI_API_KEY = "sk-test-123";
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://proxy.example.com/v1/models");
      expect((init?.headers as Record<string, string>).Authorization).toBe(
        "Bearer sk-test-123"
      );
      return jsonResponse({ data: [{ id: "other-model" }] });
    });

    const report = await runDoctor({
      provider: "openai",
      baseUrl: "https://proxy.example.com/",
      model: "custom-alias",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });

    expect(report.ok).toBe(true);
    expect(report.checks.find((c) => c.name === "Model availability")?.status).toBe("warn");
    expect(report.checks.find((c) => c.name === "Smoke translation")?.status).toBe("pass");
  });

  it("reports Ollama unreachable and missing model cleanly", async () => {
    const unreachableFetch = vi.fn(async () => {
      throw new Error("ECONNREFUSED");
    });

    const down = await runDoctor({
      provider: "ollama",
      fetchFn: unreachableFetch as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });
    expect(down.ok).toBe(false);
    expect(down.checks.find((c) => c.name === "Ollama reachability")?.status).toBe("fail");

    const tagsFetch = vi.fn(async () =>
      jsonResponse({ models: [{ name: "llama3.2:latest" }] })
    );
    const missingModel = await runDoctor({
      provider: "ollama",
      model: "qwen2.5:7b",
      fetchFn: tagsFetch as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });
    expect(missingModel.ok).toBe(false);
    expect(missingModel.checks.find((c) => c.name === "Model availability")?.detail).toContain(
      "ollama pull qwen2.5:7b"
    );

    const okSkip = await runDoctor({
      provider: "ollama",
      model: "llama3.2",
      skipTranslate: true,
      fetchFn: tagsFetch as unknown as typeof fetch,
      createProviderFn: makeProvider(),
    });
    expect(okSkip.ok).toBe(true);
    expect(okSkip.checks.find((c) => c.name === "Smoke translation")?.status).toBe("skip");
  });

  it("fails when the 1-key smoke translation returns empty output or throws", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchFn = vi.fn(async () =>
      jsonResponse({ models: [{ name: "models/gemini-3.5-flash-lite" }] })
    );

    const empty = await runDoctor({
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(async () => ({ "doctor.ping": "" })),
    });
    expect(empty.ok).toBe(false);
    expect(empty.checks.find((c) => c.name === "Smoke translation")?.status).toBe("fail");

    const boom = await runDoctor({
      provider: "gemini",
      model: "gemini-3.5-flash-lite",
      fetchFn: fetchFn as unknown as typeof fetch,
      createProviderFn: makeProvider(async () => {
        throw new Error("quota exceeded");
      }),
    });
    expect(boom.ok).toBe(false);
    expect(boom.checks.find((c) => c.name === "Smoke translation")?.detail).toContain(
      "quota exceeded"
    );
  });
});