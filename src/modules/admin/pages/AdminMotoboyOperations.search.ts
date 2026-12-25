import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca local das entregas motoboy sobre o SSOT `matchesNearbySearch`
 * (acento/caixa dobrados dos dois lados, todos os termos AND em qualquer
 * ordem entre ID, destinatário, origem/motoboy e rótulos de status/origem
 * exibidos na tabela). Consulta vazia/só espaços não filtra; termo
 * impesquisável (`%%%`) não casa nada, nunca lista tudo.
 */
export function matchesMotoboyDeliverySearch(
  delivery: {
    id?: string | null;
    recipient_name?: string | null;
    source_id?: string | null;
    driver_profile_id?: string | null;
  },
  statusLabel: string | null | undefined,
  sourceLabel: string | null | undefined,
  query: string,
): boolean {
  const searchable = [
    delivery.id,
    delivery.recipient_name,
    delivery.source_id,
    delivery.driver_profile_id,
    statusLabel,
    sourceLabel,
  ]
    .filter(Boolean)
    .join(" ");
  return matchesNearbySearch(searchable, query);
}
