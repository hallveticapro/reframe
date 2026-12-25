import { defaults, preferences, type Preferences } from "./model";

export const systemTheme = matchMedia("(prefers-color-scheme: dark)");

export function initialPrefs() {
  try {
    return preferences(localStorage.getItem("reframe"));
  } catch {
    return defaults;
  }
}

export function isDark(theme: Preferences["theme"], systemDark: boolean) {
  return theme === "Dark" || (theme === "System" && systemDark);
}

export function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "Dark" : "Light";
  document
    .querySelector("meta[name=theme-color]")
    ?.setAttribute("content", dark ? "#0d0b14" : "#f6f7f4");
}
