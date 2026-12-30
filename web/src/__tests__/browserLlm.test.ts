import { afterEach, describe, expect, it, vi } from "vitest";
import {
  askStockWithBrowserKey,
  isBrowserLlmConfigured,
  loadBrowserLlmConfig,
} from "../lib/storage/browserLlm";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("askStockWithBrowserKey", () => {
  it("retries and falls back to alternate Gemini Flash model on HTTP 503", async () => {
    const calledModels: string[] = [];
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (_input, init) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
        calledModels.push(parsed.model ?? "");

        if (parsed.model === "gemini-2.5-flash") {
          return new Response(
            JSON.stringify({ error: { message: "The model is overloaded." } }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: "<think>internal note</think>Known: LTP is ₹300. Inference: Neutral.",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      });

    const reply = await askStockWithBrowserKey(
      { provider: "gemini", model: "gemini-2.5-flash", apiKey: "test-key" },
      { ticker: "BEL", ltp: 300 },
      "Summary?",
    );

    expect(reply).toBe("Known: LTP is ₹300. Inference: Neutral.");
    expect(calledModels).toEqual([
      "gemini-2.5-flash",
      "gemini-2.5-flash",
      "gemini-flash-lite-latest",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("defaults to groq and allows keyless local ollama inference", async () => {
    window.localStorage.clear();
    expect(loadBrowserLlmConfig().provider).toBe("groq");

    const ollamaCfg = { provider: "ollama" as const, model: "llama3.2", apiKey: "" };
    expect(isBrowserLlmConfigured(ollamaCfg)).toBe(true);

    let sentAuthHeader: string | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const headers = init?.headers as Record<string, string> | undefined;
      sentAuthHeader = headers?.Authorization;
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "Known: Local reply." } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const reply = await askStockWithBrowserKey(ollamaCfg, { ticker: "TCS" }, "Status?");
    expect(reply).toBe("Known: Local reply.");
    expect(sentAuthHeader).toBeUndefined();
  });
});
