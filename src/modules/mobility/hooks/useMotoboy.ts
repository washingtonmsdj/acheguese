/**
 * useMotoboy — Entrypoint público para módulos externos
 *
 * Empresas, gastronomia e serviços usam este hook para solicitar motoboy.
 * Não contém lógica própria — delega 100% para useDelivery.
 *
 * A origem é declarada UMA vez, aqui no hook: o payload do
 * requestDelivery precisa carregar o mesmo sourceType/sourceId —
 * divergência é recusada antes de criar (onda entregas-7), e as
 * ações sobre uma entrega existente conferem a origem dela antes
 * de agir (onda entregas-6).
 *
 * A AUTORIDADE (authorizationSourceId = a empresa) segue a mesma
 * regra quando o fluxo a conhece (onda entregas-8): declarada no
 * hook, o payload pode repeti-la, mas não pode carregar a de outro
 * contexto; payload sem autoridade recebe a declarada no hook.
 * Sem declaração, o campo segue o fallback do broker.
 *
 * Uso:
 *   // Em módulo de gastronomia:
 *   // sourceId e sempre orders.id; authorizationSourceId identifica o restaurante.
 *   const motoboy = useMotoboy({ sourceType: 'gastronomy', sourceId: orderId, authorizationSourceId: restaurantId });
 *   await motoboy.requestDelivery({ ...data, authorizationSourceId: restaurantId });
 *
 *   // Em módulo de empresas (entrega avulsa, sem pedido):
 *   const motoboy = useMotoboy({ sourceType: 'business', sourceId: businessId });
 *
 *   // Em módulo de empresas (entrega de um pedido da empresa):
 *   // sourceId e orders.id; authorizationSourceId identifica a empresa.
 *   const motoboy = useMotoboy({ sourceType: 'business', sourceId: orderId, authorizationSourceId: businessId });
 *   await motoboy.requestDelivery({ ...data, authorizationSourceId: businessId });
 *
 *   // Por passageiro direto
 *   const motoboy = useMotoboy({ sourceType: 'passenger' });
 */

import { useDelivery, type CreateDeliveryData, type DeliveryProof } from "./useDelivery";
import type { SourceType } from "@/core/mobility/constants";

interface UseMotoboyOptions {
  sourceType: SourceType;
  sourceId?: string;
  authorizationSourceId?: string;
}

export function useMotoboy({
  sourceType,
  sourceId,
  authorizationSourceId,
}: UseMotoboyOptions) {
  const delivery = useDelivery(sourceType, sourceId, authorizationSourceId);

  return {
    // Estado
    activeDelivery: delivery.activeDelivery,
    deliveries: delivery.deliveries,
    isLoading: delivery.isLoading,
    isSubmitting: delivery.isSubmitting,

    // Acoes com nomes semanticos para contexto externo.
    requestDelivery: delivery.createDelivery,
    cancelDelivery: delivery.cancelDelivery,

    // Ações do motoboy (usadas no dashboard do motorista)
    confirmPickup: delivery.confirmPickup,
    startDelivery: delivery.startDelivery,
    confirmDelivery: delivery.confirmDelivery,
    failDelivery: delivery.failDelivery,

    refetch: delivery.refetch,
  };
}

// Re-exports para conveniência
export type { CreateDeliveryData, DeliveryProof };
