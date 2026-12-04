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

type NavIconId =
  | "dashboard"
  | "portfolio"
  | "stock"
  | "macro"
  | "news"
  | "consolidation"
  | "settings";

const NAV_ITEMS: Array<{
  to: string;
  label: string;
  end?: boolean;
  icon: NavIconId;
}> = [
  { to: "/", label: "Dashboard", end: true, icon: "dashboard" },
  { to: "/portfolio", label: "Portfolio", icon: "portfolio" },
  { to: "/stock/BEL", label: "Stock Research", icon: "stock" },
  { to: "/macro", label: "Macro & Factors", icon: "macro" },
  { to: "/news", label: "News Intel", icon: "news" },
  { to: "/consolidation", label: "Consolidation Lab", icon: "consolidation" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

function NavIcon({ name, className = "h-4 w-4 shrink-0" }: { name: NavIconId; className?: string }) {
  switch (name) {
    case "dashboard":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case "portfolio":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>
      );
    case "stock":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
      );
    case "macro":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 0 0 18M12 3a14.5 14.5 0 0 1 0 18" />
        </svg>
      );
    case "news":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
          <path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z" />
        </svg>
      );
    case "consolidation":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M3 6h18M7 12h10M10 18h4" />
        </svg>
      );
    case "settings":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
  }
}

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
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#080D1B] dark:text-white">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-[#202B40] dark:bg-[#10182B] md:flex">
        <div className="sticky top-0 flex h-screen flex-col justify-between p-4">
          <div className="space-y-6">
            <NavLink
              to="/"
              className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-semibold tracking-tight text-slate-900 dark:text-white"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7778F5]/15 text-[#7778F5] ring-1 ring-[#7778F5]/30 transition-colors group-hover:bg-[#7778F5] group-hover:text-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
                  <path d="M4 18V6l6 5 4-4 6 5v6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate font-semibold tracking-[-0.01em]">PORTFOLIOINTEL</span>
                <span className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-[#202B40] dark:bg-[#080D1B] dark:text-[#94A3B8]">
                  NSE
                </span>
              </div>
            </NavLink>

            <div className="space-y-1">
              <div className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400 dark:text-[#64748B]">
                Research Suite
              </div>
              <nav aria-label="Primary navigation" className="space-y-1">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                        isActive
                          ? "bg-[#7778F5]/15 text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-white"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#152038] dark:hover:text-white"
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <NavIcon
                          name={item.icon}
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? "text-[#7778F5]" : "text-slate-400 dark:text-[#64748B]"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </nav>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] dark:border-[#202B40] dark:bg-[#0B1122]">
            <div className="font-medium text-slate-700 dark:text-slate-200">
              Private Static Architecture
            </div>
            <p className="mt-1 leading-relaxed text-slate-500 dark:text-[#94A3B8]">
              Holdings and keys remain in localStorage. Never uploaded to external servers.
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-[#202B40] dark:bg-[#080D1B]/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <NavLink
                to="/"
                onClick={() => setMobileNavOpen(false)}
                aria-label="PortfolioIntel Home"
                className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900 dark:text-white md:hidden"
              >
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#7778F5]" />
                <span>Portfolio Intelligence</span>
              </NavLink>
              <span className="hidden text-xs font-medium text-slate-500 dark:text-[#94A3B8] md:inline">
                Institutional Equity Research · NSE India
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 font-mono text-[11px] dark:border-[#202B40] dark:bg-[#10182B]"
                role="group"
                aria-label="INR display unit"
              >
                {(["lakh", "crore", "exact"] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => onChangeNumberScale(unit)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      numberScale === unit
                        ? "bg-[#7778F5] text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-white"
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
                className="saas-btn-secondary py-1 font-mono text-[11px]"
              >
                {theme === "dark" ? "Light" : "Dark"}
              </button>

              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                aria-expanded={mobileNavOpen}
                aria-label="Toggle navigation menu"
                className="saas-btn-secondary py-1 text-[11px] md:hidden"
              >
                {mobileNavOpen ? "Close" : "Menu"}
              </button>
            </div>
          </div>

          {mobileNavOpen ? (
            <nav
              aria-label="Mobile navigation"
              className="grid grid-cols-2 gap-1.5 border-t border-slate-200 bg-white px-4 py-3 dark:border-[#202B40] dark:bg-[#10182B] md:hidden"
            >
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? "border-[#7778F5]/40 bg-[#7778F5]/15 text-[#5D5EE5] dark:text-white"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-[#202B40] dark:text-[#94A3B8] dark:hover:bg-[#141E36]"
                    }`
                  }
                >
                  <NavIcon name={item.icon} className="h-3.5 w-3.5 shrink-0 text-[#7778F5]" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              ))}
            </nav>
          ) : null}

          <FreshnessBanner meta={meta} loading={metaLoading} error={metaError} />
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>

        <footer className="border-t border-slate-200 bg-white px-4 py-3 text-[11px] text-slate-500 sm:px-6 dark:border-[#202B40] dark:bg-[#10182B] dark:text-[#94A3B8]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span>
              Analysis support only — not investment advice. Holdings stay in browser localStorage.
            </span>
            <span className="font-mono text-[11px]">INR · IST (Asia/Kolkata) · Static GitHub Pages</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
