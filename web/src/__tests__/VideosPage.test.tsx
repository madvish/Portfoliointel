import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveBrowserLlmConfig } from "../lib/storage/browserLlm";
import { VideosPage } from "../pages/VideosPage";

describe("VideosPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("renders synced channel live streams and analyzes pasted YouTube URL via Gemini browser key", async () => {
    saveBrowserLlmConfig({
      provider: "gemini",
      model: "gemini-2.5-flash",
      apiKey: "test-gemini-key",
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("videos.json")) {
        return new Response(
          JSON.stringify({
            source: "youtube-streams",
            channel: "MarketLiveChannel",
            as_of: new Date().toISOString(),
            freshness: "fresh",
            videos: [
              {
                id: "yt-stream001122",
                video_id: "stream001122",
                url: "https://www.youtube.com/watch?v=stream001122",
                title: "Closing Bell Live: Defence & PSU Banks",
                channel: "MarketLiveChannel",
                published_date: "2026-12-06",
                published_at: new Date().toISOString(),
                source_type: "channel_live_stream",
                tickers: ["BEL"],
                sectors: ["Defence"],
                transcript: "BEL order book remains over 3x revenue.",
                transcript_chars: 39,
                action_points: ["Track Q3 execution pace for BEL"],
                summary_pointers: ["Order visibility stays multi-year"],
                market_implication: "Constructive on defence PSUs.",
                ai_synthesized: false,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("noembed.com")) {
        return new Response(
          JSON.stringify({
            title: "RBI MPC Live Press Conference Wrap",
            author_name: "MacroDeskLive",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url.includes("generativelanguage.googleapis.com")) {
        const parsedBody = JSON.parse(String(init?.body ?? "{}")) as {
          contents?: Array<{ parts?: Array<{ fileData?: { fileUri?: string } }> }>;
        };
        expect(parsedBody.contents?.[0]?.parts?.[0]?.fileData?.fileUri).toBe(
          "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        );
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: "RBI MPC Policy Action Wrap",
                        action_points: [
                          "Watch private bank NIM expansion after liquidity stance shift",
                          "Avoid high-leverage NBFCs until funding cost peaks",
                        ],
                        summary_pointers: ["MPC kept tightening bias"],
                        transcript_excerpt: "Governor highlighted food inflation watch.",
                        tickers: ["HDFCBANK"],
                        sectors: ["Financials"],
                        market_implication: "Prefer large private banks.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("{}", { status: 404 });
    });

    render(
      <MemoryRouter>
        <VideosPage
          holdings={[
            { ticker: "BEL", quantity: 10, avgCost: 300 },
          ]}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Closing Bell Live: Defence & PSU Banks/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Track Q3 execution pace for BEL/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /View Transcript & Details/i }));
    expect(screen.getByText(/BEL order book remains over 3x revenue/i)).toBeInTheDocument();

    const urlInput = screen.getByLabelText(/YouTube video URL/i);
    fireEvent.change(urlInput, {
      target: { value: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Analyze Video/i }));

    await waitFor(() => {
      expect(screen.getByText(/RBI MPC Policy Action Wrap/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Watch private bank NIM expansion/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("portfoliointel.videos.v1")).toContain("RBI MPC Policy Action Wrap");
  });
});
