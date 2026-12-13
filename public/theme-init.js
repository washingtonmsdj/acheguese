(() => {
  const root = document.documentElement;
  const storageKey = root.dataset.themeStorageKey;
  if (!storageKey) return;

  // Escolha salva vence; sem escolha, segue o sistema operacional.
  // Nao persistir aqui: quem nao escolheu continua seguindo o sistema.
  let storedTheme = null;
  try {
    storedTheme = window.localStorage.getItem(storageKey);
  } catch {
    storedTheme = null;
  }
  const isDark =
    storedTheme === "dark" ||
    (storedTheme !== "light" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", isDark);
  root.classList.toggle("light", !isDark);
})();
