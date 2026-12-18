import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";

/**
 * Busca da lista de conversas do DM comunitário sobre o SSOT
 * `matchesNearbySearch`: acento/caixa dobrados dos dois lados e
 * multi-termo AND em qualquer ordem, cruzando nome e preview
 * ("sebastiao orcamento" acha Sebastião cuja última mensagem fala de
 * orçamento). Consulta vazia/só espaços não filtra; termo
 * impesquisável ("%%%", "___") não casa nada — nunca volta a lista
 * toda como se fosse resultado.
 */
export function matchesConversationSearch(
  conversation: { name: string; preview: string },
  query: string,
): boolean {
  return matchesNearbySearch(
    `${conversation.name} ${conversation.preview}`,
    query,
  );
}
