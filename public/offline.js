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

  const DEFAULT_CONTACTS = {
    portaria: '(27) 3333-4444',
    sindico: '(27) 9999-8888',
  };

  function textValue(value, fallback = '') {
    return typeof value === 'string' && value.trim() ? value.trim() : fallback;
  }

  function setPhone(id, value) {
    const element = document.getElementById(id);
    if (!element) return;

    element.textContent = value;
    const digits = value.replace(/\D/g, '');
    if (digits) {
      element.setAttribute(
        'href',
        digits.startsWith('55') ? `tel:+${digits}` : `tel:+55${digits}`,
      );
    }
  }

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
    statusElement.replaceChildren();

    const dot = document.createElement('span');
    dot.className = 'pulse-dot';
    dot.setAttribute('aria-hidden', 'true');
    statusElement.append(dot, document.createTextNode(isOnline ? ' Conexão restaurada!' : ' Você está offline'));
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

  function renderAlerts(alerts) {
    const alertsContainer = document.getElementById('alerts-container');
    const alertsList = document.getElementById('alerts-list');
    if (!alertsContainer || !alertsList || !Array.isArray(alerts) || alerts.length === 0) {
      return;
    }

    alertsContainer.hidden = false;
    alertsList.replaceChildren();

    alerts.forEach((alert) => {
      const item = document.createElement('div');
      item.className = 'info-item';

      const title = document.createElement('span');
      title.className = 'info-label';
      title.textContent = textValue(alert?.title, 'Aviso');

      const date = document.createElement('span');
      date.className = 'info-value';
      date.textContent = textValue(alert?.date, 'Sem data');

      item.append(title, date);
      alertsList.append(item);
    });
  }

  async function loadCriticalData() {
    setPhone('portaria-phone', DEFAULT_CONTACTS.portaria);
    setPhone('sindico-phone', DEFAULT_CONTACTS.sindico);

    if (!('caches' in window)) {
      return;
    }

    try {
      const cache = await caches.open('localconnect-critical-v1');
      const contactsResponse = await cache.match('/offline-data/emergency-contacts');

      if (contactsResponse) {
        const contacts = await contactsResponse.json();
        setPhone('portaria-phone', textValue(contacts?.portaria, DEFAULT_CONTACTS.portaria));
        setPhone('sindico-phone', textValue(contacts?.sindico, DEFAULT_CONTACTS.sindico));
      }

      const alertsResponse = await cache.match('/offline-data/important-alerts');
      if (alertsResponse) {
        renderAlerts(await alertsResponse.json());
      }
    } catch (error) {
      console.error('Erro ao carregar dados críticos:', error);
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
        'Ainda sem conexão. Tente novamente em alguns instantes.';
    }
  }

  window.addEventListener('online', updateConnectionStatus);
  window.addEventListener('offline', updateConnectionStatus);
  window.setInterval(updateConnectionStatus, 5000);

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('reconnect-button')?.addEventListener('click', tryReconnect);
    updateConnectionStatus();
    void loadCriticalData();
  });
})();
