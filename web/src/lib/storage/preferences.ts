import type { NumberScale, ThemeMode } from "../../types/portfolio";

const THEME_KEY = "portfoliointel.theme";
const SCALE_KEY = "portfoliointel.numberScale";

export function loadTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    return raw === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function loadNumberScale(): NumberScale {
  try {
    const raw = window.localStorage.getItem(SCALE_KEY);
    if (raw === "lakh" || raw === "crore" || raw === "exact") {
      return raw;
    }
    return "crore";
  } catch {
    return "crore";
  }
}

export function saveNumberScale(scale: NumberScale): void {
  try {
    window.localStorage.setItem(SCALE_KEY, scale);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}
