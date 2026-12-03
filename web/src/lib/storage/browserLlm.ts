export type BrowserLlmProviderId = "gemini" | "openrouter" | "groq";

export interface BrowserLlmConfig {
  provider: BrowserLlmProviderId;
  model: string;
  apiKey: string;
}

export const BROWSER_LLM_PRESETS: Record<
  BrowserLlmProviderId,
  { label: string; baseUrl: string; defaultModel: string }
> = {
  gemini: {
    label: "Gemini Free Tier",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultModel: "gemini-flash-latest",
  },
  openrouter: {
    label: "OpenRouter Free DeepSeek",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "deepseek/deepseek-r1-0528:free",
  },
  groq: {
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
  },
};

const BROWSER_LLM_KEY = "portfoliointel.browserLlm.v1";

export function loadBrowserLlmConfig(): BrowserLlmConfig {
  try {
    const raw = window.localStorage.getItem(BROWSER_LLM_KEY);
    if (!raw) {
      return {
        provider: "gemini",
        model: BROWSER_LLM_PRESETS.gemini.defaultModel,
        apiKey: "",
      };
    }
    const parsed = JSON.parse(raw) as Partial<BrowserLlmConfig>;
    const provider: BrowserLlmProviderId =
      parsed.provider === "openrouter" || parsed.provider === "groq" ? parsed.provider : "gemini";
    return {
      provider,
      model: parsed.model?.trim() || BROWSER_LLM_PRESETS[provider].defaultModel,
      apiKey: parsed.apiKey ?? "",
    };
  } catch {
    return {
      provider: "gemini",
      model: BROWSER_LLM_PRESETS.gemini.defaultModel,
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

export async function askStockWithBrowserKey(
  cfg: BrowserLlmConfig,
  publicContext: Record<string, unknown>,
  question: string,
): Promise<string> {
  const apiKey = cfg.apiKey.trim();
  if (!apiKey) {
    throw new Error("No browser API key configured in Settings.");
  }
  const preset = BROWSER_LLM_PRESETS[cfg.provider];
  const endpoint = `${preset.baseUrl}/chat/completions`;

  const systemPrompt =
    "You are a senior institutional equity research analyst (GAMMA PI). Answer concisely using ONLY the supplied public stock data. Separate known facts from inferences, state earnings/valuation materiality, and never invent numbers. Not investment advice.";

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: cfg.model || preset.defaultModel,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: `Question: ${question}\n\nPublic stock data:\n${JSON.stringify(publicContext)}`,
        },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`Provider returned HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content ?? "";
  return rawContent.replace(/<think>[\s\S]*?<\/think>/gi, "").trim() || "n/a (empty response)";
}
