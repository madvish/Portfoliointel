import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  askStockWithBrowserKey,
  isBrowserLlmConfigured,
  loadBrowserLlmConfig,
} from "../lib/storage/browserLlm";

interface AskStockPanelProps {
  ticker: string;
  publicContext: Record<string, unknown>;
}

const QUICK_PROMPTS = [
  "What is the #1 critical factor to verify?",
  "Red-team the bull case from this data.",
  "Are recent headlines material to earnings?",
];

export function AskStockPanel({ ticker, publicContext }: AskStockPanelProps) {
  const [cfg] = useState(() => loadBrowserLlmConfig());
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasKey = isBrowserLlmConfigured(cfg);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || !hasKey) return;
    setLoading(true);
    setError(null);
    try {
      const reply = await askStockWithBrowserKey(cfg, publicContext, trimmed);
      setAnswer(reply);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <section className="neo-panel space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#111111] dark:text-white">
            Ask About {ticker} (Browser-Side · Optional Key)
          </h2>
          <p className="mt-1 text-[11px] text-[#45454f] dark:text-[#9c9cac]">
            Sends only public ticker, price, forecast, factor, and news data — never your portfolio quantities or costs.
          </p>
        </div>
        {hasKey ? (
          <span className="border-2 border-[#111111] bg-neopop-500 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:border-white/80">
            {cfg.provider} · {cfg.model}
          </span>
        ) : null}
      </div>

      {!hasKey ? (
        <div className="neo-panel-soft p-3 text-xs text-[#2b2b35] dark:text-[#b4b4c4]">
          Paste a free Groq / OpenRouter / Gemini API key (or pick Local Ollama for unlimited offline inference) in{" "}
          <Link to="/settings" className="font-bold text-neopop-600 underline dark:text-neopop-300">
            Settings
          </Link>{" "}
          (stored strictly in browser localStorage) to enable on-demand stock Q&amp;A.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuestion(qp);
                  void submitQuestion(qp);
                }}
                className="neo-btn-secondary py-1 text-[11px]"
              >
                {qp}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Ask about ${ticker}...`}
              className="neo-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="neo-btn-primary font-mono"
            >
              {loading ? "Asking..." : "Ask"}
            </button>
          </form>

          {error ? (
            <div className="text-xs font-semibold text-red-600 dark:text-red-400">{error}</div>
          ) : null}

          {answer ? (
            <div className="neo-panel-soft whitespace-pre-wrap p-3.5 text-xs leading-relaxed text-[#111111] dark:text-[#e8e8f0]">
              {answer}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
