import {
  getServiceModeById,
  getServiceModeLabel,
} from "@/core/business/constants/serviceModes";

/**
 * Rótulo público dos modos de atendimento (detalhe territorial).
 *
 * Só exibe modo provado pelo SSOT (`serviceModes.ts`): id gravado pelo
 * seletor ou rótulo legado do catálogo, sem caixa/espaços. Ausente, vazio
 * ou desconhecido nunca vira "Presencial" inventado — sem nenhum modo
 * provado, o estado honesto é "Não informadas".
 */
export function formatProvenServiceModes(
  modosAtendimento: readonly string[] | null | undefined,
): string {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const entry of modosAtendimento ?? []) {
    const mode = getServiceModeById(entry);
    if (!mode || seen.has(mode.id)) continue;
    seen.add(mode.id);
    labels.push(getServiceModeLabel(mode.id));
  }
  return labels.length > 0 ? labels.join(", ") : "Não informadas";
}
