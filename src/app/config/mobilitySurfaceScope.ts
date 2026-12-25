import { isProductModuleEnabled } from "@/app/config/lifecycleRegistry";

/**
 * Quem decide se a Mobilidade aparece é o registro de módulos.
 *
 * Exceção só para desenvolvimento: `VITE_MOBILITY_PREVIEW=true` no servidor
 * local (`npm run dev`) mostra as telas com o módulo pausado. `import.meta.env.DEV`
 * é falso em qualquer build, então a chave não abre nada em preview ou produção.
 */
export function isMobilitySurfaceEnabled(): boolean {
  return (
    isProductModuleEnabled("mobility") ||
    (import.meta.env.DEV && import.meta.env.VITE_MOBILITY_PREVIEW === "true")
  );
}
