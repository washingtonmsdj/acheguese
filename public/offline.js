(() => {
  // Preferências de acessibilidade salvas (fonte grande/alto contraste).
  // Este script roda síncrono no <head> para aplicar antes da pintura,
  // como o theme-init.js. As chaves vêm dos data-* do offline.html para
  // não duplicar os literais do dono (src/shared/accessibility/preferences.ts).
  const root = document.documentElement;
  const highContrastKey = root.dataset.accessibilityHighContrastKey;
  const fontSizeKey = root.dataset.accessibilityFontSizeKey;

  function applyAccessibilityPreferences() {
    let highContrast = false;
    let fontSize = 'normal';

    try {
      highContrast =
        Boolean(highContrastKey) &&
        window.localStorage.getItem(highContrastKey) === 'true';
      const storedFontSize = fontSizeKey
        ? window.localStorage.getItem(fontSizeKey)
        : null;
      if (storedFontSize === 'large' || storedFontSize === 'extra-large') {
        fontSize = storedFontSize;
      }
    } catch {
      // Storage bloqueado: segue no padrão, sem quebrar a página offline.
    }

    root.classList.toggle('accessibility-high-contrast', highContrast);
    root.classList.toggle('accessibility-font-large', fontSize === 'large');
    root.classList.toggle(
      'accessibility-font-extra-large',
      fontSize === 'extra-large',
    );
  }

  applyAccessibilityPreferences();

  // Mudança de preferência em outra aba reflete aqui sem recarregar.
  window.addEventListener('storage', (event) => {
    if (
      event.key === null ||
      event.key === highContrastKey ||
      event.key === fontSizeKey
    ) {
      applyAccessibilityPreferences();
    }
  });

  // A região aria-live só é reescrita quando o estado muda: o intervalo de
  // 5s re-renderizando o mesmo texto fazia o leitor de tela repetir
  // "Você está offline" sem parar.
  let lastOnlineState = null;
  let goingHome = false;

  function renderStatus(isOnline) {
    if (isOnline === lastOnlineState) return;
    lastOnlineState = isOnline;

    const statusElement = document.getElementById('status');
    if (!statusElement) return;

    statusElement.className = isOnline ? 'status online' : 'status';
    statusElement.textContent = isOnline
      ? 'A internet voltou. Abrindo o Achegue-se…'
      : 'Você está offline. Quando a conexão voltar, o Achegue-se abre sozinho.';
  }

  function goHomeSoon() {
    if (goingHome) return;
    goingHome = true;

    window.setTimeout(() => {
      window.location.assign('/');
    }, 1000);
  }

  function updateConnectionStatus() {
    renderStatus(navigator.onLine);
    if (navigator.onLine) {
      goHomeSoon();
    }
  }

  function tryReconnect() {
    if (navigator.onLine) {
      window.location.assign('/');
      return;
    }

    // Sem alert do navegador: o retorno vai para a região aria-live.
    const feedback = document.getElementById('reconnect-feedback');
    if (feedback) {
      feedback.textContent =
        'Ainda sem conexão. Tente de novo daqui a pouco.';
    }
  }

  window.addEventListener('online', updateConnectionStatus);
  window.addEventListener('offline', updateConnectionStatus);
  window.setInterval(updateConnectionStatus, 5000);

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('reconnect-button')?.addEventListener('click', tryReconnect);
    updateConnectionStatus();
  });
})();
