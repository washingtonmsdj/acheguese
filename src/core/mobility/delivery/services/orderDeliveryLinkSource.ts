/**
 * Origens de ride que podem vincular um pedido (orders) a uma entrega.
 *
 * - "gastronomy": source_id e sempre orders.id do restaurante.
 * - "business": source_id e orders.id quando a empresa separa a
 *   autoridade (authorizationSourceId = empresa) da origem (pedido);
 *   a entrega avulsa da empresa usa source_id = business.id e nao
 *   vincula pedido nenhum — o sync confirma a existencia/tipo do
 *   pedido antes de escrever, entao avulsa nunca sincroniza.
 *
 * Qualquer outra origem ("passenger", "service", legado sujo) nao
 * participa do vinculo pedido<->entrega: fail-closed.
 */
export const ORDER_DELIVERY_LINK_SOURCE_TYPES = ["gastronomy", "business"] as const;

export type OrderDeliveryLinkSourceType =
  (typeof ORDER_DELIVERY_LINK_SOURCE_TYPES)[number];

export function isOrderDeliveryLinkSourceType(
  value: unknown,
): value is OrderDeliveryLinkSourceType {
  return (
    typeof value === "string" &&
    (ORDER_DELIVERY_LINK_SOURCE_TYPES as readonly string[]).includes(value)
  );
}
