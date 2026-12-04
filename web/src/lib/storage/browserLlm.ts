export type BrowserLlmProviderId = "groq" | "openrouter" | "ollama" | "gemini";

export interface BrowserLlmConfig {
  provider: BrowserLlmProviderId;
  model: string;
  apiKey: string;
}

export const BROWSER_LLM_PRESETS: Record<
  BrowserLlmProviderId,
  {
    label: string;
    baseUrl: string;
    defaultModel: string;
    fallbackModels: string[];
    requiresKey: boolean;
    note: string;
  }
> = {
  groq: {
    label: "Groq (Free · ~1,000 req/day)",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "openai/gpt-oss-120b",
    fallbackModels: [
      "openai/gpt-oss-20b",
      "llama-3.3-70b-versatile",
      "llama-3.1-8b-instant",
    ],
    requiresKey: true,
    note: "Free key at console.groq.com (no card required). Fast LPU inference; ~30 RPM / 1,000 req/day cap.",
  },
  openrouter: {
    label: "OpenRouter Free Router (Auto)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    fallbackModels: [
      "deepseek/deepseek-r1-0528:free",
      "meta-llama/llama-3.3-70b-instruct:free",
    ],
    requiresKey: true,
    note: "Free key at openrouter.ai (no card). 'openrouter/free' auto-rotates across active free models (~20 RPM / 50 req/day).",
  },
  ollama: {
    label: "Local Ollama (Unlimited · No Key)",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.2",
    fallbackModels: ["qwen2.5:7b", "mistral"],
    requiresKey: false,
    note: "Truly unlimited local inference on your PC (run 'OLLAMA_ORIGINS=* ollama serve'). Leave API Key blank.",
  },
  gemini: {
    label: "Google Gemini (Free Backup)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-2.5-flash",
    fallbackModels: [
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash",
      "gemini-flash-latest",
    ],
    requiresKey: true,
    note: "Google AI Studio free tier (~15 RPM). Can occasionally return 503 during peak demand.",
  },
};

const BROWSER_LLM_KEY = "portfoliointel.browserLlm.v1";

function isValidProvider(val: unknown): val is BrowserLlmProviderId {
  return val === "groq" || val === "openrouter" || val === "ollama" || val === "gemini";
}

export function isBrowserLlmConfigured(cfg: BrowserLlmConfig): boolean {
  const preset = BROWSER_LLM_PRESETS[cfg.provider];
  return !preset.requiresKey || cfg.apiKey.trim().length > 0;
}

export function loadBrowserLlmConfig(): BrowserLlmConfig {
  try {
    const raw = window.localStorage.getItem(BROWSER_LLM_KEY);
    if (!raw) {
      return {
        provider: "groq",
        model: BROWSER_LLM_PRESETS.groq.defaultModel,
        apiKey: "",
      };
    }
    const parsed = JSON.parse(raw) as Partial<BrowserLlmConfig>;
    const provider: BrowserLlmProviderId = isValidProvider(parsed.provider)
      ? parsed.provider
      : "groq";
    return {
      provider,
      model: parsed.model?.trim() || BROWSER_LLM_PRESETS[provider].defaultModel,
      apiKey: parsed.apiKey ?? "",
    };
  } catch {
    return {
      provider: "groq",
      model: BROWSER_LLM_PRESETS.groq.defaultModel,
      apiKey: "",
    };
  }
}

export function saveBrowserLlmConfig(cfg: BrowserLlmConfig): void {
  try {
    window.localStorage.setItem(BROWSER_LLM_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage errors
  }
}

export function clearBrowserLlmConfig(): void {
  try {
    window.localStorage.removeItem(BROWSER_LLM_KEY);
  } catch {
    // Ignore storage errors
  }
}

const TRANSIENT_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function extractErrorDetail(resp: Response): Promise<string> {
  try {
    const raw = await resp.json();
    const obj = Array.isArray(raw) ? raw[0] : raw;
    if (obj && typeof obj === "object") {
      const rec = obj as Record<string, unknown>;
      const inner = rec.error;
      if (inner && typeof inner === "object" && "message" in inner) {
        return String((inner as { message?: unknown }).message ?? "").slice(0, 140);
      }
      if ("message" in rec) {
        return String(rec.message ?? "").slice(0, 140);
      }
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return "";
}

async function postChatCompletion(
  endpoint: string,
  apiKey: string,
  provider: BrowserLlmProviderId,
  model: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<Response> {
  const payload: Record<string, unknown> = {
    model,
    temperature: 0.2,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
  };
  if (provider === "gemini") {
    payload.reasoning_effort = "low";
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  let resp = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  if (resp.status === 400 && "reasoning_effort" in payload) {
    delete payload.reasoning_effort;
    resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  }

  return resp;
}

export async function askStockWithBrowserKey(
  cfg: BrowserLlmConfig,
  publicContext: Record<string, unknown>,
  question: string,
): Promise<string> {
  const preset = BROWSER_LLM_PRESETS[cfg.provider];
  const apiKey = cfg.apiKey.trim();
  if (preset.requiresKey && !apiKey) {
    throw new Error("No browser API key configured in Settings.");
  }
  const endpoint = `${preset.baseUrl}/chat/completions`;
  const primary = cfg.model.trim() || preset.defaultModel;
  const candidateModels = Array.from(new Set([primary, ...preset.fallbackModels]));

  const systemPrompt =
    "You are a senior institutional equity research analyst (GAMMA PI). Answer concisely using ONLY the supplied public stock data. Separate known facts from inferences, state earnings/valuation materiality, and never invent numbers. Not investment advice.";
  const userPrompt = `Question: ${question}\n\nPublic stock data:\n${JSON.stringify(publicContext)}`;

  let lastStatus = 0;
  let lastDetail = "";

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i]!;
    if (i > 0) {
      await sleep(350);
    }

    let resp = await postChatCompletion(
      endpoint,
      apiKey,
      cfg.provider,
      model,
      systemPrompt,
      userPrompt,
    );

    // Retry once on transient overload/rate-limit before falling back to next model
    if (resp.status === 503 || resp.status === 429) {
      await sleep(900);
      resp = await postChatCompletion(
        endpoint,
        apiKey,
        cfg.provider,
        model,
        systemPrompt,
        userPrompt,
      );
    }

    if (resp.ok) {
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content ?? "";
      return rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || "n/a (empty response)";
    }

    lastStatus = resp.status;
    lastDetail = await extractErrorDetail(resp);
    if (!TRANSIENT_STATUSES.has(resp.status)) {
      break;
    }
  }

  const suffix = lastDetail ? `: ${lastDetail}` : "";
  const hint =
    lastStatus === 503
      ? " (Gemini capacity temporarily overloaded; retry in ~30s or switch provider in Settings)"
      : "";
  throw new Error(`Provider returned HTTP ${lastStatus}${suffix}${hint}`);
}
