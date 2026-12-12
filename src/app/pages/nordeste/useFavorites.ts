import { useCallback, useSyncExternalStore } from "react";

/**
 * Lugares salvos pelo visitante. Ficam só neste aparelho (localStorage) e
 * acompanham mudanças feitas em outras abas ou em outros componentes da página.
 */
const KEY = "achegue-se:gastronomia:salvos:v1";
const EVENT = "achegue-se:salvos";
const EMPTY: readonly number[] = [];

let cacheRaw: string | null = null;
let cacheList: readonly number[] = EMPTY;

function read(): readonly number[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cacheList;
  }
  if (raw === cacheRaw) return cacheList;
  cacheRaw = raw;
  try {
    const data: unknown = raw ? JSON.parse(raw) : [];
    cacheList = Array.isArray(data) ? data.filter((n): n is number => typeof n === "number") : EMPTY;
  } catch {
    cacheList = EMPTY;
  }
  return cacheList;
}

function write(list: readonly number[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* armazenamento indisponível: vale só nesta visita */
    cacheList = list;
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVENT, callback);
  };
}

export function useFavorites() {
  const list = useSyncExternalStore(subscribe, read, () => EMPTY);
  const isSaved = useCallback((id: number) => list.includes(id), [list]);
  const toggle = useCallback((id: number) => {
    const current = read();
    write(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  }, []);
  return { saved: list, isSaved, toggle };
}
