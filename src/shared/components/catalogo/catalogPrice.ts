import { formatBrl } from "@/shared/utils/currency";

/**
 * SSOT do rótulo de preço do catálogo (gestor e público).
 *
 * Semântica prometida ao gestor no formulário: preço vazio significa
 * "Consultar preço"; zero significa "Gratuito". Preço inválido
 * (não-finito ou negativo) é ausência declarada — nunca "Gratuito",
 * nunca R$ NaN e nunca derruba o card (formatBrl lança em não-finito).
 */
export function catalogPriceLabel(
  price: number | null | undefined,
): string {
  if (price === null || price === undefined || !Number.isFinite(price) || price < 0) {
    return "Consultar preço";
  }
  return price === 0 ? "Gratuito" : formatBrl(price);
}
