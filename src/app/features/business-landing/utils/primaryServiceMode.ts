import { getServiceModeById } from "@/core/business/constants/serviceModes";

/**
 * Rótulo do modo de atendimento principal exibido no card da listagem.
 *
 * Só modo provado pelo catálogo SSOT (`getServiceModeById`, por id ou
 * rótulo gravado) vira texto: o id cru (`consumo_local`) nunca é exibido,
 * desconhecido/vazio não esconde um modo provado seguinte e, sem modo
 * provado, o resultado é ausência (`null`) — nunca um "presencial"
 * inventado.
 */
export function resolvePrimaryServiceModeLabel(
  modes: readonly string[] | undefined,
): string | null {
  for (const mode of modes ?? []) {
    const proven = getServiceModeById(mode);
    if (proven) return proven.label;
  }
  return null;
}
