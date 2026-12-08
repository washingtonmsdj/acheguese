import {
  loadMapLibreRuntime,
  preloadMapLibreRuntime,
  prewarmMapLibreWorkers,
} from "../../runtime/loadMapLibreRuntime";

/** Aquece somente engine/CSS/worker sem carregar o componente React. */
export function preloadMapLibreAdapterRuntime(): Promise<void> {
  return preloadMapLibreRuntime();
}

/**
 * Aquece engine, runtime React e pool de workers para o adaptador selecionado.
 * Mantém preloading fora do módulo do componente para preservar Fast Refresh.
 */
function preloadAdapterRuntime(adapterRuntime: Promise<unknown>): Promise<void> {
  return Promise.all([
    loadMapLibreRuntime(),
    adapterRuntime,
    prewarmMapLibreWorkers(),
  ]).then(() => undefined);
}

/** Aquece o runtime passivo para mapas sem interação ou marcadores. */
export function preloadPassiveMapLibreAdapterRuntime(): Promise<void> {
  return preloadAdapterRuntime(import("./MapLibrePassiveRuntime"));
}

/** Aquece o runtime completo para mapas interativos ou com marcadores. */
export function preloadFullMapLibreAdapterRuntime(): Promise<void> {
  return preloadAdapterRuntime(import("./MapLibreAdapterRuntime"));
}
