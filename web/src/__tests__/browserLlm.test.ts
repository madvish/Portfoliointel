import { afterEach, describe, expect, it, vi } from "vitest";
import { askStockWithBrowserKey } from "../lib/storage/browserLlm";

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
      "gemini-2.5-flash-lite",
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
