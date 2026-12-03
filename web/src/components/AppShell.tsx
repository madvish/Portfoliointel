import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { MetaPayload } from "../types/data";
import type { NumberScale, ThemeMode } from "../types/portfolio";
import { FreshnessBanner } from "./FreshnessBanner";

interface AppShellProps {
  children: ReactNode;
  meta: MetaPayload | null;
  metaLoading: boolean;
  metaError: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  numberScale: NumberScale;
  onChangeNumberScale: (scale: NumberScale) => void;
}

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", end: true },
  { to: "/portfolio", label: "Portfolio" },
  { to: "/stock/BEL", label: "Stock" },
  { to: "/macro", label: "Macro" },
  { to: "/news", label: "News" },
  { to: "/consolidation", label: "Consolidation" },
  { to: "/settings", label: "Settings" },
];

export function AppShell({
  children,
  meta,
  metaLoading,
  metaError,
  theme,
  onToggleTheme,
  numberScale,
  onChangeNumberScale,
}: AppShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-4">
            <NavLink
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2 font-mono text-sm font-bold tracking-tight text-slate-900 dark:text-zinc-100"
            >
              <span className="inline-block h-2 w-2 rounded-sm bg-sky-500" />
              <span>PORTFOLIOINTEL</span>
              <span className="rounded border border-slate-300 px-1 py-0.5 text-[10px] font-normal text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
                NSE
              </span>
            </NavLink>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 font-mono text-[11px] dark:border-zinc-800 dark:bg-zinc-900"
              role="group"
              aria-label="INR display unit"
            >
              {(["lakh", "crore", "exact"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onChangeNumberScale(unit)}
                  className={`rounded px-2 py-0.5 uppercase transition-colors ${
                    numberScale === unit
                      ? "bg-sky-500 text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }`}
                >
                  {unit === "lakh" ? "L" : unit === "crore" ? "Cr" : "₹"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              {theme === "dark" ? "LIGHT" : "DARK"}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle navigation menu"
              className="rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-700 md:hidden dark:border-zinc-800 dark:text-zinc-300"
            >
              {mobileNavOpen ? "CLOSE" : "MENU"}
            </button>
          </div>
        </div>

        {mobileNavOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-2 gap-1 border-t border-slate-200 px-4 py-2 md:hidden dark:border-zinc-800"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `rounded px-2.5 py-1.5 text-xs font-medium ${
                    isActive
                      ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                      : "text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-900"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        ) : null}

        <FreshnessBanner meta={meta} loading={metaLoading} error={metaError} />
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">{children}</main>

      <footer className="border-t border-slate-200 bg-white px-4 py-2.5 text-[11px] text-slate-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-500">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>
            Analysis support only — not investment advice. Holdings stay in browser localStorage.
          </span>
          <span className="font-mono">INR · IST (Asia/Kolkata) · Static GitHub Pages</span>
        </div>
      </footer>
    </div>
  );
}
