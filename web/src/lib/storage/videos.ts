import { BROWSER_LLM_PRESETS, type BrowserLlmConfig } from "./browserLlm";
import type { VideoIntelItem } from "../../types/data";

const SAVED_VIDEOS_KEY = "portfoliointel.videos.v1";
const TRANSIENT_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

export function parseYouTubeVideoId(raw: string): string | null {
  const val = (raw ?? "").trim();
  if (!val) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(val)) return val;
  try {
    const u = new URL(val);
    const host = u.hostname.toLowerCase();
    const parts = u.pathname.split("/").filter(Boolean);
    if (host.includes("youtu.be") && parts[0] && /^[A-Za-z0-9_-]{11}$/.test(parts[0])) {
      return parts[0];
    }
    if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      if (
        parts.length >= 2 &&
        (parts[0] === "live" || parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "v") &&
        parts[1] &&
        /^[A-Za-z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function loadSavedVideos(): VideoIntelItem[] {
  try {
    const raw = window.localStorage.getItem(SAVED_VIDEOS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VideoIntelItem[]) : [];
  } catch {
    return [];
  }
}

export function saveAnalyzedVideo(item: VideoIntelItem): VideoIntelItem[] {
  const prev = loadSavedVideos().filter((v) => v.id !== item.id && v.video_id !== item.video_id);
  const next = [item, ...prev].slice(0, 40);
  try {
    window.localStorage.setItem(SAVED_VIDEOS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function removeSavedVideo(id: string): VideoIntelItem[] {
  const next = loadSavedVideos().filter((v) => v.id !== id);
  try {
    window.localStorage.setItem(SAVED_VIDEOS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export async function fetchYouTubeOEmbed(
  videoId: string,
): Promise<{ title?: string; author?: string }> {
  try {
    const target = `https://www.youtube.com/watch?v=${videoId}`;
    const resp = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(target)}`);
    if (!resp.ok) return {};
    const data = (await resp.json()) as { title?: unknown; author_name?: unknown };
    return {
      title: typeof data.title === "string" ? data.title.trim() : undefined,
      author: typeof data.author_name === "string" ? data.author_name.trim() : undefined,
    };
  } catch {
    return {};
  }
}

function cleanJsonText(raw: string): Record<string, unknown> {
  const stripped = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(stripped);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("LLM did not return a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function analyzeWithGeminiDirect(
  apiKey: string,
  preferredModel: string,
  videoUrl: string,
  transcript: string,
  promptText: string,
): Promise<{ parsed: Record<string, unknown>; model: string }> {
  const candidates = Array.from(
    new Set([preferredModel, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"].filter(Boolean)),
  );
  let lastStatus = 0;
  let lastErr = "";

  for (let i = 0; i < candidates.length; i += 1) {
    const model = candidates[i]!;
    if (i > 0) await sleep(350);

    const parts: Array<Record<string, unknown>> = [];
    if (!transcript.trim()) {
      parts.push({ fileData: { mimeType: "video/*", fileUri: videoUrl } });
    }
    parts.push({ text: promptText });

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    });

    let resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (resp.status === 429 || resp.status === 503) {
      await sleep(900);
      resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
    }

    if (resp.ok) {
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (!text.trim()) throw new Error("Gemini returned an empty response.");
      return { parsed: cleanJsonText(text), model };
    }

    lastStatus = resp.status;
    try {
      const errObj = (await resp.json()) as { error?: { message?: string } };
      lastErr = errObj.error?.message?.slice(0, 140) ?? "";
    } catch {
      lastErr = "";
    }
    if (!TRANSIENT_STATUSES.has(resp.status)) break;
  }

  throw new Error(`Gemini HTTP ${lastStatus}${lastErr ? `: ${lastErr}` : ""}`);
}

async function analyzeTranscriptOpenAiCompat(
  cfg: BrowserLlmConfig,
  promptText: string,
): Promise<{ parsed: Record<string, unknown>; model: string }> {
  const preset = BROWSER_LLM_PRESETS[cfg.provider];
  const apiKey = cfg.apiKey.trim();
  const endpoint = `${preset.baseUrl}/chat/completions`;
  const candidates = Array.from(new Set([cfg.model.trim() || preset.defaultModel, ...preset.fallbackModels]));

  let lastStatus = 0;
  let lastErr = "";

  for (let i = 0; i < candidates.length; i += 1) {
    const model = candidates[i]!;
    if (i > 0) await sleep(350);

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const makeBody = (withJsonFmt: boolean) =>
      JSON.stringify({
        model,
        temperature: 0.2,
        ...(withJsonFmt ? { response_format: { type: "json_object" } } : {}),
        messages: [
          {
            role: "system",
            content:
              "You are an institutional Indian equity & macro strategist. Respond strictly with valid JSON matching the user schema. Extract ONLY grounded bulleted action points (no paragraphs).",
          },
          { role: "user", content: promptText },
        ],
      });

    let resp = await fetch(endpoint, { method: "POST", headers, body: makeBody(true) });
    if (resp.status === 400) {
      resp = await fetch(endpoint, { method: "POST", headers, body: makeBody(false) });
    }
    if (resp.status === 429 || resp.status === 503) {
      await sleep(900);
      resp = await fetch(endpoint, { method: "POST", headers, body: makeBody(false) });
    }

    if (resp.ok) {
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content ?? "";
      if (!raw.trim()) throw new Error("Provider returned empty content.");
      return { parsed: cleanJsonText(raw), model };
    }

    lastStatus = resp.status;
    try {
      const errObj = (await resp.json()) as { error?: { message?: string } };
      lastErr = errObj.error?.message?.slice(0, 140) ?? "";
    } catch {
      lastErr = "";
    }
    if (!TRANSIENT_STATUSES.has(resp.status)) break;
  }

  throw new Error(`Provider HTTP ${lastStatus}${lastErr ? `: ${lastErr}` : ""}`);
}

export async function analyzeVideoInBrowser(
  cfg: BrowserLlmConfig,
  params: {
    videoId: string;
    url: string;
    title: string;
    channel?: string;
    publishedDate?: string;
    sourceType?: VideoIntelItem["source_type"];
    transcript?: string;
    holdingsTickers: string[];
  },
): Promise<VideoIntelItem> {
  const preset = BROWSER_LLM_PRESETS[cfg.provider];
  const apiKey = cfg.apiKey.trim();
  if (preset.requiresKey && !apiKey) {
    throw new Error("Configure your browser LLM API key in Settings first.");
  }

  const transcript = (params.transcript ?? "").trim();
  if (!transcript && cfg.provider !== "gemini") {
    throw new Error(
      "YouTube blocks browser transcript downloads via CORS on static sites. Paste the transcript below for Groq/OpenRouter/Ollama, or select Google Gemini in Settings to analyze YouTube URLs directly.",
    );
  }

  const watchUrl = `https://www.youtube.com/watch?v=${params.videoId}`;
  const schemaInstruction = JSON.stringify({
    title: "Concise video title",
    action_points: ["4 to 8 concrete actionable bullet pointers (levels, stock/sector posture, triggers, risks)"],
    summary_pointers: ["3 to 5 crisp bulleted takeaways from the talk"],
    transcript_excerpt: "Optional key verbatim/summarized transcript pointers (when watching via URL)",
    tickers: ["NSE tickers mentioned from portfolio/India market, e.g. BEL, HDFCBANK"],
    sectors: ["Sectors discussed, e.g. Financials, Defence"],
    market_implication: "1 concise takeaway for Indian equity/portfolio positioning",
  });

  const promptText = [
    `Analyze this YouTube equity/macro video for an Indian NSE portfolio (User holdings: ${params.holdingsTickers.join(", ") || "none uploaded"}).`,
    `Title: ${params.title}`,
    params.channel ? `Channel: ${params.channel}` : "",
    transcript
      ? `Transcript:\n${transcript.slice(0, 16000)}`
      : `Watch this public YouTube video directly (${watchUrl}), transcribe the core market discussion, and extract action points.`,
    `Return ONLY valid JSON following this structure (bullets only, NO narrative paragraphs):\n${schemaInstruction}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const { parsed, model } =
    cfg.provider === "gemini"
      ? await analyzeWithGeminiDirect(apiKey, cfg.model, watchUrl, transcript, promptText)
      : await analyzeTranscriptOpenAiCompat(cfg, promptText);

  const toStrArray = (v: unknown, max: number): string[] =>
    Array.isArray(v)
      ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max)
      : [];

  const actionPoints = toStrArray(parsed.action_points, 10);
  const summaryPointers = toStrArray(parsed.summary_pointers, 8);
  const tickers = Array.from(
    new Set(toStrArray(parsed.tickers, 15).map((t) => t.toUpperCase())),
  );
  const sectors = toStrArray(parsed.sectors, 6);
  const transcriptOut =
    transcript || (typeof parsed.transcript_excerpt === "string" ? parsed.transcript_excerpt.trim() : "");
  const nowIso = new Date().toISOString();

  return {
    id: `yt-${params.videoId}`,
    video_id: params.videoId,
    url: watchUrl,
    title:
      typeof parsed.title === "string" && parsed.title.trim()
        ? parsed.title.trim()
        : params.title,
    channel: params.channel?.trim() || "YouTube",
    published_date: params.publishedDate || nowIso.slice(0, 10),
    published_at: nowIso,
    source_type: params.sourceType ?? "browser_analyzed",
    tickers,
    sectors,
    transcript: transcriptOut,
    transcript_chars: transcriptOut.length,
    action_points: actionPoints.length > 0 ? actionPoints : summaryPointers,
    summary_pointers: summaryPointers.length > 0 ? summaryPointers : actionPoints.slice(0, 4),
    market_implication:
      typeof parsed.market_implication === "string" ? parsed.market_implication.trim() : "",
    ai_synthesized: true,
    model,
  };
}
