import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  askStockWithBrowserKey,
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

  const hasKey = cfg.apiKey.trim().length > 0;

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
    <section className="space-y-3 rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
            Ask About {ticker} (Browser-Side · Optional Key)
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            Sends only public ticker, price, forecast, factor, and news data — never your portfolio quantities or costs.
          </p>
        </div>
        {hasKey ? (
          <span className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] text-sky-600 dark:text-sky-400">
            {cfg.provider} · {cfg.model}
          </span>
        ) : null}
      </div>

      {!hasKey ? (
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
          Paste a free Gemini / OpenRouter / Groq API key in{" "}
          <Link to="/settings" className="font-semibold text-sky-600 underline dark:text-sky-400">
            Settings
          </Link>{" "}
          (stored strictly in browser localStorage) to enable on-demand stock Q&amp;A.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuestion(qp);
                  void submitQuestion(qp);
                }}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:border-sky-500 hover:text-sky-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-sky-400"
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
              className="flex-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-sky-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="rounded bg-sky-600 px-3 py-1.5 font-mono text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-40"
            >
              {loading ? "Asking..." : "Ask"}
            </button>
          </form>

          {error ? (
            <div className="text-xs text-red-600 dark:text-red-400">{error}</div>
          ) : null}

          {answer ? (
            <div className="whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {answer}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
