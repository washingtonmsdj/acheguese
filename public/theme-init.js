(() => {
  const root = document.documentElement;

  const readStored = (storageKey) => {
    if (!storageKey) return null;
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  };

  const themeStorageKey = root.dataset.themeStorageKey;
  if (themeStorageKey) {
    // Escolha salva vence; sem escolha, segue o sistema operacional.
    // Nao persistir aqui: quem nao escolheu continua seguindo o sistema.
    const storedTheme = readStored(themeStorageKey);
    const isDark =
      storedTheme === "dark" ||
      (storedTheme !== "light" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    root.classList.toggle("dark", isDark);
    root.classList.toggle("light", !isDark);
  }

  // Preferencias de acessibilidade persistidas (fonte grande/alto
  // contraste) tambem antes da primeira pintura, em toda superficie:
  // sem isto a home publica pintava no padrao e saltava quando o React
  // aplicava as classes. Chaves vem dos data-* do index.html (mesmo
  // padrao do tema); classes espelham src/shared/accessibility/preferences.ts,
  // com paridade travada em teste. Valor invalido cai no padrao.
  const highContrastKey = root.dataset.accessibilityHighContrastStorageKey;
  const fontSizeKey = root.dataset.accessibilityFontSizeStorageKey;
  if (highContrastKey || fontSizeKey) {
    root.classList.toggle(
      "accessibility-high-contrast",
      readStored(highContrastKey) === "true",
    );
    const fontSize = readStored(fontSizeKey);
    root.classList.toggle("accessibility-font-large", fontSize === "large");
    root.classList.toggle(
      "accessibility-font-extra-large",
      fontSize === "extra-large",
    );
  }
})();
