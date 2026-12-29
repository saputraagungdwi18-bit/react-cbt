export type ThemeMode = "light" | "dark" | "system";

const KEY = "cbt-theme";
const mql =
  typeof window !== "undefined"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

export function getTheme(): ThemeMode {
  const v =
    typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

export function applyTheme(mode: ThemeMode) {
  const dark = mode === "dark" || (mode === "system" && !!mql?.matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function setTheme(mode: ThemeMode) {
  localStorage.setItem(KEY, mode);
  applyTheme(mode);
}

// Dipanggil sekali saat aplikasi dimuat, dan ikut berubah saat sistem berganti tema
export function initTheme() {
  applyTheme(getTheme());
  mql?.addEventListener("change", () => {
    if (getTheme() === "system") applyTheme("system");
  });
}
