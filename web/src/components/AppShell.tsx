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
    <div className="flex min-h-screen flex-col bg-alabaster-100 text-[#1a1815] dark:bg-obsidian-950 dark:text-[#ece8df]">
      <header className="sticky top-0 z-20 border-b border-[#e3ddd1] bg-[#fdfcf9]/90 backdrop-blur-md dark:border-[#20242e] dark:bg-obsidian-950/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-5">
            <NavLink
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="group flex items-center gap-2.5 font-mono text-sm font-semibold tracking-[0.12em] text-[#1a1815] dark:text-[#f2ede3]"
            >
              <span className="inline-block h-2 w-2 rotate-45 bg-champagne-600 transition-transform group-hover:scale-110 dark:bg-champagne-500" />
              <span>PORTFOLIOINTEL</span>
              <span className="rounded border border-[#dad3c4] bg-alabaster-100 px-1.5 py-0.5 text-[10px] font-medium tracking-widest text-[#6c6559] dark:border-[#2a2f3c] dark:bg-obsidian-900 dark:text-[#9c968a]">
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
                    `rounded-md px-2.5 py-1.5 text-xs font-medium tracking-wide transition-colors ${
                      isActive
                        ? "border border-champagne-600/30 bg-champagne-500/12 text-champagne-700 dark:border-champagne-500/30 dark:bg-champagne-500/12 dark:text-champagne-300"
                        : "border border-transparent text-[#645d52] hover:bg-alabaster-200/70 hover:text-[#1a1815] dark:text-[#948e82] dark:hover:bg-obsidian-900 dark:hover:text-[#ece8df]"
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
              className="inline-flex rounded-lg border border-[#dfd8ca] bg-alabaster-100 p-0.5 font-mono text-[11px] dark:border-[#262b36] dark:bg-obsidian-900"
              role="group"
              aria-label="INR display unit"
            >
              {(["lakh", "crore", "exact"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onChangeNumberScale(unit)}
                  className={`rounded-md px-2 py-0.5 uppercase transition-colors ${
                    numberScale === unit
                      ? "bg-champagne-600 font-semibold text-white dark:bg-champagne-500 dark:text-obsidian-950"
                      : "text-[#6d665a] hover:text-[#1a1815] dark:text-[#8f897d] dark:hover:text-[#ece8df]"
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
              className="rounded-lg border border-[#dfd8ca] bg-white px-2.5 py-1 font-mono text-[11px] font-medium tracking-wider text-[#4b453b] transition hover:border-champagne-600/50 hover:text-champagne-700 dark:border-[#262b36] dark:bg-obsidian-900 dark:text-[#c7c1b6] dark:hover:border-champagne-500/40 dark:hover:text-champagne-300"
            >
              {theme === "dark" ? "LIGHT" : "DARK"}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle navigation menu"
              className="rounded-lg border border-[#dfd8ca] bg-white px-2.5 py-1 font-mono text-[11px] text-[#4b453b] md:hidden dark:border-[#262b36] dark:bg-obsidian-900 dark:text-[#c7c1b6]"
            >
              {mobileNavOpen ? "CLOSE" : "MENU"}
            </button>
          </div>
        </div>

        {mobileNavOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-2 gap-1.5 border-t border-[#e5dfd3] bg-[#fdfcf9] px-4 py-2.5 md:hidden dark:border-[#20242e] dark:bg-obsidian-950"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    isActive
                      ? "border border-champagne-600/30 bg-champagne-500/12 text-champagne-700 dark:border-champagne-500/30 dark:text-champagne-300"
                      : "text-[#645d52] hover:bg-alabaster-200/70 dark:text-[#948e82] dark:hover:bg-obsidian-900"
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

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>

      <footer className="border-t border-[#e3ddd1] bg-[#fdfcf9]/80 px-4 py-3 text-[11px] text-[#787164] sm:px-6 dark:border-[#20242e] dark:bg-obsidian-950/90 dark:text-[#7c766b]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span>
            Analysis support only — not investment advice. Holdings stay in browser localStorage.
          </span>
          <span className="font-mono tracking-wide">INR · IST (Asia/Kolkata) · Static GitHub Pages</span>
        </div>
      </footer>
    </div>
  );
}
