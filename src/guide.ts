import "@fontsource-variable/dm-sans/wght.css";
import "./style.css";
import "./guides.css";
import { applyTheme, initialPrefs, isDark, systemTheme } from "./theme";

function setTheme() {
  applyTheme(isDark(initialPrefs().theme, systemTheme.matches));
}

setTheme();
systemTheme.addEventListener("change", setTheme);
window.addEventListener("storage", setTheme);
