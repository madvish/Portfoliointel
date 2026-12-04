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
    <section className="saas-card space-y-3.5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            Ask About {ticker} (Browser-Side · Optional Key)
          </h2>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Sends only public ticker, price, forecast, factor, and news data — never your portfolio quantities or costs.
          </p>
        </div>
        {hasKey ? (
          <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-medium text-[#8585F5] ring-1 ring-[#8585F5]/30">
            {cfg.provider} · {cfg.model}
          </span>
        ) : null}
      </div>

      {!hasKey ? (
        <div className="saas-card-subtle p-3.5 text-xs font-normal text-slate-600 dark:text-[#A0AEC0]">
          Paste a free Groq / OpenRouter / Gemini API key (or pick Local Ollama for unlimited offline inference) in{" "}
          <Link to="/settings" className="font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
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
                className="saas-btn-secondary py-1 text-[11px]"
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
              className="saas-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={loading || !question.trim()}
              className="saas-btn-primary"
            >
              {loading ? "Asking..." : "Ask"}
            </button>
          </form>

          {error ? (
            <div className="text-xs font-medium text-red-600 dark:text-[#F06575]">{error}</div>
          ) : null}

          {answer ? (
            <div className="saas-card-subtle whitespace-pre-wrap p-3.5 text-xs font-normal leading-relaxed text-slate-700 dark:text-[#E8EDF5]">
              {answer}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
