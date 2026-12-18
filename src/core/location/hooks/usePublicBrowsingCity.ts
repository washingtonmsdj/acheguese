import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { useUserTerritory } from "@/core/location/hooks/useUserTerritory";
import { isValidSlug } from "@/shared/validation/validators/common.validators";

const STORAGE_KEY = "acheguese:last-browsing-city";

export interface PublicBrowsingCity {
  state: string;
  city: string;
  source: "url" | "selector" | "storage" | "account" | "default";
}

interface StoredBrowsingCity {
  state: string;
  city: string;
}



function normalizeSlug(value: string): string {
  return value.trim().toLowerCase();
}

function isStateSlug(value: string | undefined): value is string {
  return Boolean(value && /^[a-z]{2}$/i.test(value.trim()));
}

/**
 * SSOT de validação da cidade de navegação: UF de 2 letras + slug válido
 * (isValidSlug). Qualquer fonte (URL, storage, conta, seletor) passa aqui;
 * inválido nunca vira território ativo nem entra no cityBasePath.
 */
function validateBrowsingCity(
  state: unknown,
  city: unknown,
): StoredBrowsingCity | null {
  if (typeof state !== "string" || typeof city !== "string") return null;
  const normalizedState = normalizeSlug(state);
  const normalizedCity = normalizeSlug(city);
  if (!/^[a-z]{2}$/.test(normalizedState)) return null;
  if (!isValidSlug(normalizedCity)) return null;
  return { state: normalizedState, city: normalizedCity };
}

function readStoredCity(): StoredBrowsingCity | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredBrowsingCity>;
    return validateBrowsingCity(parsed.state, parsed.city);
  } catch {
    return null;
  }
}

function writeStoredCity(value: StoredBrowsingCity): void {
  // Persistência é cache, não fonte da verdade: quota/modo privado não
  // pode derrubar a seleção nem o efeito de sincronização com a URL.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // segue sem persistir; a seleção em memória continua válida
  }
}

export function parsePublicBrowsingCityFromPathname(pathname: string): StoredBrowsingCity | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length < 2 || !isStateSlug(parts[0])) return null;
  return validateBrowsingCity(parts[0], parts[1]);
}

function parseStateCityFromPublicPath(path: string): StoredBrowsingCity | null {
  const parts = path.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return validateBrowsingCity(parts[0], parts[1]);
}

export function usePublicBrowsingCity() {
  const { pathname } = useLocation();
  const { homeCity } = useUserTerritory();
  const [selectedCity, setSelectedCityState] = useState<StoredBrowsingCity | null>(null);

  const urlCity = useMemo(() => parsePublicBrowsingCityFromPathname(pathname), [pathname]);
  const storedCity = readStoredCity();
  const accountCity = useMemo(
    () => (homeCity ? parseStateCityFromPublicPath(homeCity.path) : null),
    [homeCity],
  );

  const active = useMemo<PublicBrowsingCity>(() => {
    if (urlCity) return { ...urlCity, source: "url" };
    if (selectedCity) return { ...selectedCity, source: "selector" };
    if (storedCity) return { ...storedCity, source: "storage" };
    if (accountCity) return { ...accountCity, source: "account" };
    return {
      state: TERRITORY_CONFIG.launch.state,
      city: TERRITORY_CONFIG.launch.city,
      source: "default",
    };
  }, [urlCity, selectedCity, storedCity, accountCity]);

  useEffect(() => {
    if (!urlCity) return;
    writeStoredCity(urlCity);
    setSelectedCityState((current) => {
      if (current?.state === urlCity.state && current.city === urlCity.city) return current;
      return urlCity;
    });
  }, [urlCity]);

  const setSelectedCity = useCallback((state: string, city: string) => {
    const normalized = validateBrowsingCity(state, city);
    if (!normalized) {
      throw new Error("Cidade de navegação inválida.");
    }
    writeStoredCity(normalized);
    setSelectedCityState(normalized);
  }, []);

  const cityBasePath = `/${active.state}/${active.city}`;

  return {
    active,
    cityBasePath,
    setSelectedCity,
  };
}
