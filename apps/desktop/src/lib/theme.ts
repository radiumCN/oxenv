export type ThemeMode = "dark" | "light" | "system";

const STORAGE_KEY = "oxenv.theme";

export function loadThemeMode(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // ignore storage errors
  }
  return "dark";
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

export function resolveEffectiveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "system") {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  }
  return mode;
}

export function applyThemeMode(mode: ThemeMode): "dark" | "light" {
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  if (effective === "light") {
    root.classList.remove("dark");
    root.classList.add("ox-light");
    root.style.colorScheme = "light";
  } else {
    root.classList.add("dark");
    root.classList.remove("ox-light");
    root.style.colorScheme = "dark";
  }
  return effective;
}
