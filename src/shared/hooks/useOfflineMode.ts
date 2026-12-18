import { useState, useEffect, useCallback } from "react";

import {
  LEGACY_OFFLINE_CRITICAL_CACHE_NAME,
  OFFLINE_ALERTS_CACHE_PATH,
  OFFLINE_CONTACTS_CACHE_PATH,
  OFFLINE_CRITICAL_CACHE_NAME,
  OFFLINE_CRITICAL_STORAGE_KEY,
  loadCriticalData,
  sanitizeCriticalData,
  type OfflineCriticalData,
} from "@/shared/offline/criticalData";

interface UseOfflineModeReturn {
  isOnline: boolean;
  isServiceWorkerReady: boolean;
  hasCriticalData: boolean;
  cacheCriticalData: (data: OfflineCriticalData) => Promise<boolean>;
  clearCache: () => Promise<boolean>;
}

export function useOfflineMode(): UseOfflineModeReturn {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isServiceWorkerReady, setIsServiceWorkerReady] = useState(false);
  const [hasCriticalData, setHasCriticalData] = useState(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Verificar se Service Worker está ativo
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then(() => setIsServiceWorkerReady(true))
        .catch(() => setIsServiceWorkerReady(false));
    }

    // Só conta como salvo o pacote íntegro e com dado real do usuário;
    // string qualquer no storage não é dado crítico.
    setHasCriticalData(loadCriticalData() !== null);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const cacheCriticalData = useCallback(
    async (data: OfflineCriticalData): Promise<boolean> => {
      const sanitized = sanitizeCriticalData(data);
      // Sem dado real ou sem Cache Storage, a página offline não tem o
      // que ler: falhar em vez de anunciar sucesso falso.
      if (!sanitized || !("caches" in window)) return false;

      try {
        const cache = await caches.open(OFFLINE_CRITICAL_CACHE_NAME);
        await cache.put(
          OFFLINE_CONTACTS_CACHE_PATH,
          new Response(JSON.stringify(sanitized.emergencyContacts), {
            headers: { "Content-Type": "application/json" },
          }),
        );
        await cache.put(
          OFFLINE_ALERTS_CACHE_PATH,
          new Response(JSON.stringify(sanitized.importantAlerts), {
            headers: { "Content-Type": "application/json" },
          }),
        );
        window.localStorage.setItem(
          OFFLINE_CRITICAL_STORAGE_KEY,
          JSON.stringify(sanitized),
        );
        await caches.delete(LEGACY_OFFLINE_CRITICAL_CACHE_NAME);
        setHasCriticalData(true);
        return true;
      } catch {
        return false;
      }
    },
    [],
  );

  const clearCache = useCallback(async (): Promise<boolean> => {
    try {
      window.localStorage.removeItem(OFFLINE_CRITICAL_STORAGE_KEY);

      // Só os caches de dados críticos: apagar todos destruía também o
      // precache do service worker (shell e página offline).
      if ("caches" in window) {
        await Promise.all([
          caches.delete(OFFLINE_CRITICAL_CACHE_NAME),
          caches.delete(LEGACY_OFFLINE_CRITICAL_CACHE_NAME),
        ]);
      }

      setHasCriticalData(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  return {
    isOnline,
    isServiceWorkerReady,
    hasCriticalData,
    cacheCriticalData,
    clearCache,
  };
}
