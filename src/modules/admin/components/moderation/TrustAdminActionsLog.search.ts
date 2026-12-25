import type { TrustAdminAction } from "@/core/trust";
import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Rotulo exibido no badge do audit log — fonte unica para a tela e
 * para a busca, sem duplicar a traducao do action_type.
 */
export function trustAdminActionLabel(
  actionType: TrustAdminAction["action_type"],
): string {
  switch (actionType) {
    case "warning":
      return "Aviso";
    case "temporary_restriction":
      return "Restricao temporaria";
    case "clear_restriction":
      return "Desbloqueio";
    default:
      return actionType;
  }
}

/**
 * Busca local do audit log de moderacao sobre o SSOT
 * matchesNearbySearch: acento/caixa dobrados dos dois lados e
 * multi-termo AND em qualquer ordem entre rotulo exibido, tipo cru
 * (sem sublinhado: "temporary restriction"), motivo, notas, papel
 * e ids. Consulta vazia/so espacos nao filtra; termo
 * impesquisavel ("%%%"/"___") nao casa nada — nunca lista tudo.
 */
export function matchesTrustAdminActionSearch(
  item: TrustAdminAction,
  query: string,
): boolean {
  const searchable = [
    trustAdminActionLabel(item.action_type),
    item.action_type.replace(/_/g, " "),
    item.reason,
    item.notes ?? "",
    item.subject_role,
    item.subject_profile_id,
    item.applied_by_profile_id,
  ].join(" ");
  return matchesNearbySearch(searchable, query);
}
