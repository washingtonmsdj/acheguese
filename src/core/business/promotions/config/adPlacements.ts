import type { AdPlacementKey } from "../types";

/**
 * SSOT das posições com superfície de entrega viva.
 *
 * `sidebar_widget` é consumido por `CommunityOverviewSurface` e
 * `feed_sponsored` por `ClassificadoGrid`/`ServicesList` (via
 * `useAdDelivery`). `banner_top`/`banner_bottom` existem no contrato
 * (`AdPlacementKey`, histórico e admin), mas nenhuma superfície os
 * entrega: oferecer ou aceitar solicitação neles cria campanha
 * aprovável/pagável que nunca aparece. Ao ligar uma superfície nova,
 * adicionar a chave aqui — página e serviço seguem esta lista.
 */
export const DELIVERABLE_AD_PLACEMENT_KEYS = [
  "sidebar_widget",
  "feed_sponsored",
] as const satisfies readonly AdPlacementKey[];

export type DeliverableAdPlacementKey =
  (typeof DELIVERABLE_AD_PLACEMENT_KEYS)[number];

export function isDeliverableAdPlacementKey(
  value: AdPlacementKey,
): value is DeliverableAdPlacementKey {
  return (DELIVERABLE_AD_PLACEMENT_KEYS as readonly AdPlacementKey[]).includes(
    value,
  );
}
