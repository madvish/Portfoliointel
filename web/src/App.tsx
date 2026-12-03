import { useEffect, useState } from "react";
import { HashRouter, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { fetchDataFile } from "./lib/dataClient";
import { loadHoldings, saveHoldings } from "./lib/storage/holdings";
import {
  loadNumberScale,
  loadTheme,
  saveNumberScale,
  saveTheme,
} from "./lib/storage/preferences";
import { ConsolidationPage } from "./pages/ConsolidationPage";
import { DashboardPage } from "./pages/DashboardPage";
import { MacroPage } from "./pages/MacroPage";
import { NewsPage } from "./pages/NewsPage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { SettingsPage } from "./pages/SettingsPage";
import { StockDetailPage } from "./pages/StockDetailPage";
import type { MetaPayload } from "./types/data";
import type { Holding, NumberScale, ThemeMode } from "./types/portfolio";

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [numberScale, setNumberScale] = useState<NumberScale>(() => loadNumberScale());
  const [holdings, setHoldings] = useState<Holding[]>(() => loadHoldings());
  const [meta, setMeta] = useState<MetaPayload | null>(null);
  const [metaLoading, setMetaLoading] = useState<boolean>(true);
  const [metaError, setMetaError] = useState<string | null>(null);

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
  }, []);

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
        <Routes>
          <Route
            path="/"
            element={<DashboardPage holdings={holdings} numberScale={numberScale} />}
          />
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
          <Route path="/stock/:ticker" element={<StockDetailPage />} />
          <Route path="/macro" element={<MacroPage />} />
          <Route path="/news" element={<NewsPage holdings={holdings} />} />
          <Route path="/consolidation" element={<ConsolidationPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </AppShell>
    </HashRouter>
  );
}

export default App;
