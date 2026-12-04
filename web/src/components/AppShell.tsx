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
    <div className="flex min-h-screen flex-col bg-chalk-100 text-[#111111] dark:bg-neoblack-950 dark:text-[#f4f4ef]">
      <header className="sticky top-0 z-20 border-b-2 border-[#111111] bg-white dark:border-[#32323f] dark:bg-neoblack-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-5">
            <NavLink
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="group flex items-center gap-2.5 font-display text-sm font-bold tracking-[0.08em] text-[#111111] dark:text-white"
            >
              <span className="inline-block h-3 w-3 border-2 border-[#111111] bg-neopop-500 shadow-neo-light-sm transition-transform group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 dark:border-white dark:shadow-neo-sm" />
              <span>PORTFOLIOINTEL</span>
              <span className="border-2 border-[#111111] bg-chalk-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-widest text-[#111111] dark:border-[#393947] dark:bg-neoblack-950 dark:text-[#b4b4c4]">
                NSE
              </span>
            </NavLink>

            <nav aria-label="Primary navigation" className="hidden items-center gap-1.5 md:flex">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `border-2 px-2.5 py-1 text-xs font-bold uppercase tracking-wider transition ${
                      isActive
                        ? "border-[#111111] bg-neopop-500 text-white shadow-neo-light-sm dark:border-[#e6e6e0] dark:shadow-neo-sm"
                        : "border-transparent text-[#45454f] hover:border-[#111111] hover:bg-chalk-100 hover:text-[#111111] dark:text-[#a2a2b2] dark:hover:border-[#393947] dark:hover:bg-neoblack-850 dark:hover:text-white"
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
              className="inline-flex border-2 border-[#111111] bg-chalk-100 p-0.5 font-mono text-[11px] dark:border-[#393947] dark:bg-neoblack-950"
              role="group"
              aria-label="INR display unit"
            >
              {(["lakh", "crore", "exact"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => onChangeNumberScale(unit)}
                  className={`px-2 py-0.5 font-bold uppercase transition-colors ${
                    numberScale === unit
                      ? "bg-neopop-500 text-white"
                      : "text-[#45454f] hover:text-[#111111] dark:text-[#9c9cac] dark:hover:text-white"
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
              className="neo-btn-secondary py-1 font-mono text-[11px]"
            >
              {theme === "dark" ? "LIGHT" : "DARK"}
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-label="Toggle navigation menu"
              className="neo-btn-secondary py-1 font-mono text-[11px] md:hidden"
            >
              {mobileNavOpen ? "CLOSE" : "MENU"}
            </button>
          </div>
        </div>

        {mobileNavOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-2 gap-1.5 border-t-2 border-[#111111] bg-white px-4 py-2.5 md:hidden dark:border-[#32323f] dark:bg-neoblack-900"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `border-2 px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider ${
                    isActive
                      ? "border-[#111111] bg-neopop-500 text-white shadow-neo-light-sm dark:border-[#e6e6e0] dark:shadow-neo-sm"
                      : "border-[#111111]/30 text-[#45454f] hover:border-[#111111] dark:border-[#2a2a35] dark:text-[#a2a2b2]"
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

      <footer className="border-t-2 border-[#111111] bg-white px-4 py-3 text-[11px] text-[#45454f] sm:px-6 dark:border-[#32323f] dark:bg-neoblack-900 dark:text-[#8f8fa0]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <span className="font-medium">
            Analysis support only — not investment advice. Holdings stay in browser localStorage.
          </span>
          <span className="font-mono font-semibold uppercase tracking-wider">INR · IST (Asia/Kolkata) · Static GitHub Pages</span>
        </div>
      </footer>
    </div>
  );
}
