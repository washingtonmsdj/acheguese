/**
 * Modelo de apresentação da lista de grupos territoriais (onda 336A).
 *
 * SSOT do que a página pode afirmar a partir da leitura:
 * - erro com grupos já confirmados não apaga a lista (banner de leitura
 *   desatualizada); erro sem leitura confirmada é erro, nunca vazio;
 * - status fora do contrato (active/inactive) é desconhecido — nunca
 *   "Inativo" com botão "Ativar" que o hook (onda 335A) recusaria;
 * - contagem de bairros deduplica membros e leitura ausente/inválida
 *   vira "--", nunca 0 inventado. Zero medido continua 0.
 */

export type TerritorialGroupsView = "loading" | "error" | "ready" | "ready-stale";

export function resolveTerritorialGroupsView(input: {
  isLoading: boolean;
  hasError: boolean;
  groupCount: number;
}): TerritorialGroupsView {
  if (input.isLoading) return "loading";
  if (input.hasError) return input.groupCount > 0 ? "ready-stale" : "error";
  return "ready";
}

export interface TerritorialGroupStatusPresentation {
  label: string;
  badgeVariant: "default" | "secondary" | "outline";
  toggleLabel: string | null;
}

export function territorialGroupStatusPresentation(
  status: string,
): TerritorialGroupStatusPresentation {
  if (status === "active") {
    return { label: "Ativo", badgeVariant: "default", toggleLabel: "Desativar" };
  }
  if (status === "inactive") {
    return { label: "Inativo", badgeVariant: "secondary", toggleLabel: "Ativar" };
  }
  const detail = status?.trim() ? ` (${status.trim()})` : "";
  return {
    label: `Status desconhecido${detail}`,
    badgeVariant: "outline",
    toggleLabel: null,
  };
}

export function formatTerritorialGroupMemberCount(
  members: ReadonlyArray<{ id?: unknown }> | null | undefined,
): string {
  if (!Array.isArray(members)) return "-- bairros";
  const ids = new Set<string>();
  for (const member of members) {
    if (!member || typeof member.id !== "string" || !member.id) {
      return "-- bairros";
    }
    ids.add(member.id);
  }
  return `${ids.size} bairros`;
}
