import { useEffect, useState } from "react";
import { HashRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { fetchDataFile, useAutoRefreshTick } from "./lib/dataClient";
import { loadHoldings, saveHoldings } from "./lib/storage/holdings";
import {
  loadNumberScale,
  loadTheme,
  saveNumberScale,
  saveTheme,
} from "./lib/storage/preferences";
import {
  loadConvictionWeights,
  loadFactorOverrides,
  saveConvictionWeights,
  saveFactorOverrides,
} from "./lib/storage/research";
import { ConsolidationPage } from "./pages/ConsolidationPage";
import { DashboardPage } from "./pages/DashboardPage";
import { MacroPage } from "./pages/MacroPage";
import { MorningBriefPage } from "./pages/MorningBriefPage";
import { NewsPage } from "./pages/NewsPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { ReportsPage } from "./pages/ReportsPage";
import { VideosPage } from "./pages/VideosPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import type { MetaPayload } from "./types/data";
import type {
  ConvictionWeights,
  Holding,
  NumberScale,
  ThemeMode,
} from "./types/portfolio";

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [numberScale, setNumberScale] = useState<NumberScale>(() => loadNumberScale());
  const [holdings, setHoldings] = useState<Holding[]>(() => loadHoldings());
  const [convictionWeights, setConvictionWeights] = useState<ConvictionWeights>(() =>
    loadConvictionWeights(),
  );
  const [factorOverrides, setFactorOverrides] = useState<Record<string, Record<string, number>>>(
    () => loadFactorOverrides(),
  );
  const [meta, setMeta] = useState<MetaPayload | null>(null);
  const [metaLoading, setMetaLoading] = useState<boolean>(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveNumberScale(numberScale);
  }, [numberScale]);

  useEffect(() => {
    saveHoldings(holdings);
  }, [holdings]);

  useEffect(() => {
    saveConvictionWeights(convictionWeights);
  }, [convictionWeights]);

  useEffect(() => {
    saveFactorOverrides(factorOverrides);
  }, [factorOverrides]);

  useEffect(() => {
    let active = true;
    void fetchDataFile<MetaPayload>("meta.json").then((res) => {
      if (!active) return;
      setMeta(res.data);
      setMetaError(res.error);
      setMetaLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  return (
    <HashRouter>
      <AppShell
        meta={meta}
        metaLoading={metaLoading}
        metaError={metaError}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        numberScale={numberScale}
        onChangeNumberScale={setNumberScale}
      >
        <ErrorBoundary>
          <Routes>
            <Route
              path="/"
              element={
                <DashboardPage
                  holdings={holdings}
                  numberScale={numberScale}
                  meta={meta}
                  metaError={metaError}
                />
              }
            />
            <Route path="/brief" element={<MorningBriefPage />} />
            <Route
              path="/portfolio"
              element={
                <PortfolioPage
                  holdings={holdings}
                  onChangeHoldings={setHoldings}
                  numberScale={numberScale}
                />
              }
            />
            <Route
              path="/stock/:ticker"
              element={
                <StockDetailPage
                  holdings={holdings}
                  convictionWeights={convictionWeights}
                  factorOverrides={factorOverrides}
                  theme={theme}
                />
              }
            />
            <Route
              path="/macro"
              element={<MacroPage holdings={holdings} factorOverrides={factorOverrides} />}
            />
            <Route path="/news" element={<NewsPage holdings={holdings} />} />
            <Route path="/reports" element={<ReportsPage holdings={holdings} />} />
            <Route path="/videos" element={<VideosPage holdings={holdings} />} />
            <Route
              path="/consolidation"
              element={
                <ConsolidationPage
                  holdings={holdings}
                  convictionWeights={convictionWeights}
                  factorOverrides={factorOverrides}
                />
              }
            />
            <Route
              path="/settings"
              element={
                <SettingsPage
                  convictionWeights={convictionWeights}
                  onChangeConvictionWeights={setConvictionWeights}
                  factorOverrides={factorOverrides}
                  onChangeFactorOverrides={setFactorOverrides}
                />
              }
            />
          </Routes>
        </ErrorBoundary>
      </AppShell>
    </HashRouter>
  );
}

export default App;
