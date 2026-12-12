import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type Theme = "dark" | "light";

function getThemeStorageKey(): string | null {
  if (typeof document === "undefined") return null;
  return document.documentElement.dataset.themeStorageKey ?? null;
}

function getStoredTheme(): Theme | null {
  const storageKey = getThemeStorageKey();
  if (!storageKey) return null;
  try {
    const stored = localStorage.getItem(storageKey);
    return stored === "dark" || stored === "light" ? stored : null;
  } catch {
    return null;
  }
}

function getSystemTheme(): Theme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getInitialTheme(): Theme {
  // Escolha salva vence; sem escolha, segue o sistema (igual ao
  // bootstrap public/theme-init.js, sem flash na primeira pintura).
  return getStoredTheme() ?? getSystemTheme();
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(getInitialTheme);
  // So persiste quando a pessoa escolhe (toggle). Persistir o tema
  // vindo do sistema congelaria a escolha e o site pararia de
  // acompanhar o sistema operacional.
  const userChoseRef = useRef(getStoredTheme() !== null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("light", theme === "light");
    root.classList.toggle("dark", theme === "dark");

    if (!userChoseRef.current) return;
    const storageKey = getThemeStorageKey();
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      // Storage can be unavailable in restricted browsing contexts.
    }
  }, [theme]);

  useEffect(() => {
    if (userChoseRef.current) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (!userChoseRef.current) setThemeState(getSystemTheme());
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const toggleTheme = useCallback(() => {
    userChoseRef.current = true;
    setThemeState((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  return { theme, toggleTheme };
}
