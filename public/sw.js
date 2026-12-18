// Service Worker: push + cache allowlist (nunca API/HTML/privado no
// Cache Storage). Bump de SW_VERSION purga caches antigos no activate.
const SW_VERSION = '2.1.1';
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

let pushSequence = 0;

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sameOriginAsset(value, fallback) {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value) ? value : fallback;
}

function resolvePushTag(payload, data) {
  if (typeof payload.tag === 'string' && payload.tag.trim()) {
    return { tag: payload.tag, renotify: true };
  }
  const identity = [data.notificationId, data.conversationId, data.threadId, data.id].find(
    (value) => typeof value === 'string' && value.trim(),
  );
  if (identity) {
    const scope = typeof data.type === 'string' && data.type.trim() ? data.type : 'notification';
    return { tag: `${scope}:${identity}`, renotify: true };
  }
  pushSequence += 1;
  return { tag: `push:${Date.now()}:${pushSequence}`, renotify: false };
}

function buildPushNotification(payload) {
  const data = isPlainObject(payload.data) ? payload.data : {};
  const { tag, renotify } = resolvePushTag(payload, data);
  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter(
          (action) =>
            isPlainObject(action) &&
            typeof action.action === 'string' &&
            action.action.trim() &&
            typeof action.title === 'string' &&
            action.title.trim(),
        )
        .map((action) => ({ action: action.action, title: action.title }))
    : [];

  return {
    title:
      typeof payload.title === 'string' && payload.title.trim()
        ? payload.title
        : 'Nova Notificação',
    options: {
      body: typeof payload.body === 'string' ? payload.body : '',
      icon: sameOriginAsset(payload.icon, '/icon-192x192.png'),
      badge: sameOriginAsset(payload.badge, '/badge-72x72.png'),
      image: sameOriginAsset(payload.image, undefined),
      data,
      tag,
      renotify,
      requireInteraction: payload.requireInteraction === true,
      actions,
      vibrate: [200, 100, 200],
      timestamp: Date.now(),
    },
  };
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    const parsed = event.data ? event.data.json() : null;
    if (isPlainObject(parsed)) payload = parsed;
  } catch (error) {
    console.error('[SW] Error processing push:', error);
  }

  const { title, options } = buildPushNotification(payload);
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event);
  event.notification.close();

  if (event.action) {
    console.log('[SW] Action clicked:', event.action);
    const actionUrl = getActionUrl(event.action, event.notification.data);
    if (actionUrl) event.waitUntil(openOrFocusNotificationUrl(actionUrl));
    return;
  }

  const urlToOpen = getNotificationUrl(event.notification.data);

  event.waitUntil(openOrFocusNotificationUrl(urlToOpen));
});

async function openOrFocusNotificationUrl(urlToOpen) {
  const targetUrl = new URL(urlToOpen, self.location.origin).href;
  const clientList = await clients.matchAll({
    type: 'window',
    includeUncontrolled: true,
  });
  for (const client of clientList) {
    if (client.url === targetUrl && 'focus' in client) return client.focus();
  }
  if (clients.openWindow) return clients.openWindow(urlToOpen);
  return undefined;
}

self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notification closed:', event);
  const data = event.notification.data;
  if (data && data.trackDismissal) {
    console.log('[SW] Tracking dismissal for:', data);
  }
});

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

const MAX_NOTIFICATION_URL_LENGTH = 2048;

const ENCODED_PATH_SEPARATOR_PATTERN = /%(?:25)*(?:2f|5c)/i;

function canonicalizeNotificationPathname(pathname) {
  if (
    pathname.startsWith('//') ||
    pathname.includes('\\') ||
    ENCODED_PATH_SEPARATOR_PATTERN.test(pathname)
  ) {
    return null;
  }

  const segments = [];
  for (const rawSegment of pathname.split('/').filter(Boolean)) {
    let decoded;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      return null;
    }
    if (/[\u0000-\u001f\u007f/\\]/.test(decoded)) return null;

    const segment = decoded.toLowerCase();
    if (segment === '.') continue;
    if (segment === '..') {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return `/${segments.join('/')}`;
}

function isPausedNotificationPathname(pathname) {
  if (PAUSED_NOTIFICATION_ROUTE_PATTERN.test(pathname)) return true;
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length < 3 || !/^[a-z]{2}$/.test(segments[0])) return false;
  return PAUSED_NOTIFICATION_ROUTE_PATTERN.test(
    `/${segments.slice(2).join('/')}`,
  );
}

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
  const canonicalPathname = canonicalizeNotificationPathname(pathname);
  if (!canonicalPathname || isPausedNotificationPathname(canonicalPathname)) {
    return fallbackUrl;
  }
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

  if (request.headers.has('authorization') || request.headers.has('range')) {
    return;
  }

  if (url.pathname === '/sw.js' || url.pathname === '/service-worker.js') {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
  } else if (isFont(url)) {
    event.respondWith(cacheFirst(request, CACHE_NAMES.fonts));
  } else if (isHashedStaticAsset(url)) {
    event.respondWith(cacheFirst(request, CACHE_NAMES.static));
  } else if (isImage(url)) {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAMES.images));
  } else if (isUnhashedStaticAsset(url) || url.pathname === '/manifest.json') {
    event.respondWith(staleWhileRevalidate(request, CACHE_NAMES.static));
  }
});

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
