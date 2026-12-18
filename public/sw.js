/**
 * Service Worker - Push Notifications + Caching
 *
 * Handles:
 * - Push notifications
 * - Asset caching (allowlist: somente asset publico cacheavel)
 * - Image caching (Stale-While-Revalidate)
 * - Offline fallback
 *
 * Cache runtime e allowlist, nunca denylist de rotas privadas: API,
 * navegacao (HTML), JSON arbitrario e qualquer GET fora da allowlist
 * sao network-only. Resposta com no-store/no-cache/private, status
 * diferente de 200, Set-Cookie ou request com Authorization/Range
 * jamais entra no Cache Storage (que e por origem, sem dono: serviria
 * conteudo de um usuario a outro no mesmo aparelho apos logout).
 *
 * @version 2.1.0
 */

// Bump obrigatorio: o activate apaga caches fora de CACHE_NAMES, purgando
// os caches runtime antigos que podiam conter HTML/API privado.
const SW_VERSION = '2.1.0';
const IS_LOCALHOST =
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1' ||
  self.location.hostname === '::1';
const OFFLINE_FALLBACK_URL = '/offline.html';

const CACHE_NAMES = {
  static: `static-v${SW_VERSION}`,
  images: `images-v${SW_VERSION}`,
  fonts: `fonts-v${SW_VERSION}`,
};

const CACHE_LIMITS = {
  images: 100,
};

const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  OFFLINE_FALLBACK_URL,
  '/offline.js',
  '/icon-192x192.png',
  '/icon-512x512.png',
  '/badge-72x72.png',
];

self.addEventListener('install', (event) => {
  console.log(`[SW ${SW_VERSION}] Installing...`);

  if (IS_LOCALHOST) {
    event.waitUntil(self.skipWaiting());
    return;
  }

  event.waitUntil(
    caches.open(CACHE_NAMES.static)
      .then((cache) =>
        // addAll e atomico: um asset 404 derrubava todo o precache
        // (inclusive o fallback offline). Cada asset falha sozinho.
        Promise.allSettled(STATIC_ASSETS.map((asset) => cache.add(asset)))
      )
      .then(() => self.skipWaiting())
      .catch((error) => {
        console.error('[SW] Error caching static assets:', error);
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', (event) => {
  console.log(`[SW ${SW_VERSION}] Activating...`);

  if (IS_LOCALHOST) {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .then(() => self.registration.unregister())
        .then(() => self.clients.claim())
    );
    return;
  }

  event.waitUntil(
    Promise.all([
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => !Object.values(CACHE_NAMES).includes(name))
            .map((name) => {
              console.log('[SW] Deleting old cache:', name);
              return caches.delete(name);
            })
        );
      }),
      self.clients.claim(),
    ])
  );
});

self.addEventListener('push', (event) => {
  console.log('[SW] Push received:', event);

  if (!event.data) {
    console.log('[SW] Push event has no data');
    return;
  }

  try {
    const data = event.data.json();
    console.log('[SW] Push data:', data);

    const title = data.title || 'Nova Notificação';
    const options = {
      body: data.body || '',
      icon: data.icon || '/icon-192x192.png',
      badge: data.badge || '/badge-72x72.png',
      image: data.image,
      data: data.data || {},
      tag: data.tag || 'default',
      requireInteraction: data.requireInteraction || false,
      actions: data.actions || [],
      vibrate: [200, 100, 200],
      timestamp: Date.now(),
    };

    event.waitUntil(self.registration.showNotification(title, options));
  } catch (error) {
    console.error('[SW] Error processing push:', error);
  }
});

self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event);
  event.notification.close();

  if (event.action) {
    console.log('[SW] Action clicked:', event.action);
    const actionUrl = getActionUrl(event.action, event.notification.data);
    if (actionUrl) event.waitUntil(clients.openWindow(actionUrl));
    return;
  }

  const urlToOpen = getNotificationUrl(event.notification.data);

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url === urlToOpen && 'focus' in client) return client.focus();
        }
        if (clients.openWindow) return clients.openWindow(urlToOpen);
      })
  );
});

self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notification closed:', event);
  const data = event.notification.data;
  if (data && data.trackDismissal) {
    console.log('[SW] Tracking dismissal for:', data);
  }
});

/**
 * Bloco gerado do SSOT `src/shared/utils/internalPathSafety.ts` — NÃO
 * editar à mão. A região marcada é cópia verbatim do módulo (o SW é
 * standalone e não importa de `src/`); drift é barrado por
 * `tests/architecture/service-worker-notification-url.test.ts`.
 */
// <sw-shared:internal-path-safety>
const ENCODED_PATH_SEPARATOR_REGEX = /%(?:25)*(?:2f|5c)/i;

/**
 * Caminho interno seguro: começa com "/" simples, sem "\" nem separador
 * codificado (%2f/%5c, inclusive duplo %252f) no pathname. O parser de
 * URL do navegador trata "\" como "/" em esquemas especiais, então
 * "/\evil.example.com" resolveria para o host externo (open redirect
 * disfarçado de link interno).
 *
 * @param {string} input
 * @returns {boolean}
 */
function isSafeInternalPath(input) {
  if (!input.startsWith('/') || input.startsWith('//')) return false;
  const pathname = input.split(/[?#]/, 1)[0] ?? input;
  return !pathname.includes('\\') && !ENCODED_PATH_SEPARATOR_REGEX.test(pathname);
}

/**
 * @param {string} input
 * @returns {boolean}
 */
function hasControlCharacters(input) {
  for (let index = 0; index < input.length; index += 1) {
    const charCode = input.charCodeAt(index);
    if (charCode <= 31 || charCode === 127) {
      return true;
    }
  }
  return false;
}
// </sw-shared:internal-path-safety>

/**
 * Espelho de `INPUT_VALIDATION.MAX_URL_LENGTH`
 * (`src/shared/config/security.config.ts`); igualdade barrada pelo
 * mesmo teste de arquitetura, nunca divergir à mão.
 */
const MAX_NOTIFICATION_URL_LENGTH = 2048;

/**
 * Push é superfície de confiança e nunca abre destino externo — nem
 * https legítimo (externo continua só na inbox, onde o usuário vê o
 * destino). Resolve qualquer `data.url`/ação do payload para um caminho
 * interno seguro da própria origem, ou para o fallback interno:
 * - string de 1..MAX_NOTIFICATION_URL_LENGTH, sem controle e sem
 *   espaço nas bordas (payload não ganha trim-e-aceita);
 * - caminho começando com "/" precisa passar no predicado SSOT
 *   `isSafeInternalPath` (barra `//host`, `/\host`, `/%2f`, `/%5c`,
 *   `/%252f` no pathname);
 * - absoluto só é aceito se https da própria origem, reconstruído só
 *   com pathname+search+hash (descarta userinfo/host) e revalidado;
 * - qualquer outra coisa (`http:`, `javascript:`, `data:`, `mailto:`,
 *   `#hash`, relativo sem barra, outra origem, não-string) é fallback;
 * - por fim o gate de rota pausada sobre o pathname normalizado.
 * Retorna URL absoluta da própria origem: `clients.openWindow` e a
 * comparação de foco do `notificationclick` usam a mesma forma.
 */

/**
 * Push payloads can outlive a product release. Messaging and Notifications are
 * horizontal platform capabilities and must remain reachable independently of
 * product verticals. Destinations owned by paused product modules fail closed
 * to the active Notifications inbox instead of reopening those modules.
 *
 * A service worker cannot import the TypeScript lifecycle SSOT
 * (src/app/config/productModuleRegistry.ts via lifecycleRegistry/launchScope),
 * so this pattern mirrors it: business, gastronomy, services and events are
 * active and intentionally absent; every segment below belongs to a paused
 * module (community, classifieds, touristPoints, education, jobs,
 * communication, mobility, coupons, gamification, publicAnalytics,
 * communityAlerts/Issues/LostFound/Communication and billing).
 * /perfil/familia is the paused familySafety surface; the profiles
 * capability itself stays active, so only that subroute fails closed.
 */
const PAUSED_NOTIFICATION_ROUTE_PATTERN =
  /^\/(?:community|comunidade|classificados|classifieds|pontos-turisticos|tourist-points|educacao|education|vagas|jobs|oportunidades|comunicacao|communication|mobility|mobilidade|track|cupons|coupons|ranking|gamificacao|gamification|analytics|alertas|achados-perdidos|achados-e-perdidos|problemas|planos|checkout)(?:\/|$)|^\/settings\/subscription(?:\/|$)|^\/perfil\/familia(?:\/|$)/i;

function getLaunchSafeNotificationUrl(url, fallback = '/notificacoes') {
  const fallbackUrl = new URL(fallback, self.location.origin).href;
  if (typeof url !== 'string') return fallbackUrl;
  if (
    url.length === 0 ||
    url.length > MAX_NOTIFICATION_URL_LENGTH ||
    url !== url.trim() ||
    hasControlCharacters(url)
  ) {
    return fallbackUrl;
  }

  let path;
  if (url.startsWith('/')) {
    if (!isSafeInternalPath(url)) return fallbackUrl;
    path = url;
  } else {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return fallbackUrl;
    }
    if (parsed.protocol !== 'https:' || parsed.origin !== self.location.origin) {
      return fallbackUrl;
    }
    path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!isSafeInternalPath(path)) return fallbackUrl;
  }

  const pathname = path.split(/[?#]/, 1)[0] ?? path;
  if (PAUSED_NOTIFICATION_ROUTE_PATTERN.test(pathname)) return fallbackUrl;
  return new URL(path, self.location.origin).href;
}

function getNotificationUrl(data) {
  if (!data) return getLaunchSafeNotificationUrl('/notificacoes');

  switch (data.type) {
    case 'message':
      return getLaunchSafeNotificationUrl(data.url, '/mensagens');

    case 'ride':
      return getLaunchSafeNotificationUrl('/mobilidade');

    case 'order':
      return data.orderId
        ? getLaunchSafeNotificationUrl(
            `/gastronomia/pedidos/${encodeURIComponent(String(data.orderId))}`
          )
        : getLaunchSafeNotificationUrl('/notificacoes');

    case 'payment':
      return getLaunchSafeNotificationUrl('/settings/subscription');

    case 'security':
      return getLaunchSafeNotificationUrl('/conta/seguranca');

    case 'social':
    case 'system':
      return getLaunchSafeNotificationUrl(data.url);

    default:
      return getLaunchSafeNotificationUrl(data.url);
  }
}

function getActionUrl(action, data) {
  switch (action) {
    case 'view':
      return getNotificationUrl(data);

    case 'reply':
      return getLaunchSafeNotificationUrl(data?.url, '/mensagens');

    case 'settings':
      return getLaunchSafeNotificationUrl('/conta/notificacoes');

    default:
      return getLaunchSafeNotificationUrl('/notificacoes');
  }
}

function sendMessageToClients(message) {
  return self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    .then((clients) => {
      clients.forEach((client) => {
        client.postMessage(message);
      });
    });
}

self.addEventListener('sync', (event) => {
  console.log('[SW] Sync event:', event.tag);
  if (event.tag === 'sync-notifications') {
    event.waitUntil(syncNotifications());
  }
});

async function syncNotifications() {
  console.log('[SW] Syncing notifications...');
}

self.addEventListener('periodicsync', (event) => {
  console.log('[SW] Periodic sync event:', event.tag);
  if (event.tag === 'check-notifications') {
    event.waitUntil(checkForNewNotifications());
  }
});

async function checkForNewNotifications() {
  console.log('[SW] Checking for new notifications...');
}

console.log(`[SW ${SW_VERSION}] Loaded`);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;
  if (IS_LOCALHOST) return;
  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.includes('/vite/dist/client/') ||
    request.destination === 'websocket'
  ) {
    return;
  }

  // Request autenticada ou parcial nunca e cacheada nem servida do cache:
  // Authorization amarra a resposta a um usuario e Range gera 206, que o
  // Cache Storage rejeita (cache.put lancava sem tratamento).
  if (request.headers.has('authorization') || request.headers.has('range')) {
    return;
  }

  // O proprio SW nunca sai do cache: update precisa sempre vir da rede
  // (vercel.json ja manda no-store para os dois entrypoints).
  if (url.pathname === '/sw.js' || url.pathname === '/service-worker.js') {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
  } else if (isFont(url)) {
    event.respondWith(cacheFirst(request, CACHE_NAMES.fonts));
  } else if (isHashedStaticAsset(url)) {
    // /assets/* tem hash no nome e Cache-Control immutable: cache-first.
    event.respondWith(cacheFirst(request, CACHE_NAMES.static));
  } else if (isImage(url)) {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAMES.images));
  } else if (isUnhashedStaticAsset(url) || url.pathname === '/manifest.json') {
    // JS/CSS sem hash (/theme-init.js, /offline.js) e manifest mudam sem
    // trocar de URL: stale-while-revalidate, nunca cache-first eterno.
    event.respondWith(staleWhileRevalidate(request, CACHE_NAMES.static));
  }
  // Todo o resto e network-only, sem respondWith: /api/*, JSON arbitrario
  // (/release.json), sitemap/robots e qualquer GET fora da allowlist nao
  // entram no Cache Storage nem sao servidos dele.
});

/**
 * Unico portao de escrita no Cache Storage. Respeita o que o servidor
 * declarou (vercel.json manda no-store para HTML/SW/release.json) em vez
 * de gravar qualquer resposta ok, como o handler anterior fazia.
 */
function isCacheableResponse(response) {
  if (!response || response.status !== 200) return false;
  if (response.type === 'opaque' || response.type === 'error') return false;
  if (response.headers.has('set-cookie')) return false;
  const cacheControl = response.headers.get('cache-control') || '';
  return !/(?:^|,)\s*(?:no-store|no-cache|private)\b/i.test(cacheControl);
}

async function putCache(cache, request, response) {
  if (!isCacheableResponse(response)) return;
  try {
    await cache.put(request, response.clone());
  } catch (error) {
    // Quota/put rejeitado nunca quebra a resposta entregue a pagina.
    console.error('[SW] Cache put failed:', error);
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  if (cached) return cached;

  try {
    const response = await fetch(request);
    await putCache(cache, request, response);
    return response;
  } catch (error) {
    console.error('[SW] Fetch failed:', error);
    return new Response('Offline', { status: 503 });
  }
}

/**
 * Navegacao e network-first SEM gravar o HTML: a shell de rota privada
 * (/conta, /admin, /central) nao pode ficar no Cache Storage para ser
 * servida depois do logout. Offline, serve a shell publica precacheada
 * ('/') para o SPA bootar e aplicar os proprios gates, ou a pagina
 * offline se nem ela existir.
 */
async function networkFirstNavigation(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const shell = await caches.match('/');
    if (shell) return shell;
    const offlineFallback = await caches.match(OFFLINE_FALLBACK_URL);
    if (offlineFallback) return offlineFallback;
    return new Response('Offline', { status: 503 });
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request)
    .then(async (response) => {
      await putCache(cache, request, response);
      if (cacheName === CACHE_NAMES.images) {
        await limitCacheSize(cacheName, CACHE_LIMITS.images);
      }
      return response;
    })
    .catch(() => cached || new Response('Offline', { status: 503 }));

  return cached || fetchPromise;
}

function isHashedStaticAsset(url) {
  return (
    url.pathname.startsWith('/assets/') &&
    /\.(js|css)$/i.test(url.pathname)
  );
}

function isUnhashedStaticAsset(url) {
  return /\.(js|css)$/i.test(url.pathname);
}

function isImage(url) {
  return /\.(png|jpg|jpeg|gif|svg|webp|avif|ico)$/i.test(url.pathname);
}

function isFont(url) {
  return /\.(woff2?|ttf|otf)$/i.test(url.pathname);
}

async function limitCacheSize(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();

  if (keys.length > maxItems) {
    const toDelete = keys.slice(0, keys.length - maxItems);
    await Promise.all(toDelete.map((key) => cache.delete(key)));
  }
}
