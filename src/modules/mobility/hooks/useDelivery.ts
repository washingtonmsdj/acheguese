import type { ConfirmQuote } from "@/modules/mobility/hooks/useQuoteConfirmation";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
/**
 * useDelivery - Hook oficial para solicitacao e acompanhamento de motoboy
 *
 * Reutiliza o motor de mobilidade (dispatch, pricing, realtime, state machine).
 * Empresas, gastronomia e servicos usam este hook como entrypoint.
 *
 * SSOT: RideOperationalService -> ride_requests (ride_mode = 'motoboy')
 */

import { useState, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/core/auth";
import { profileService } from "@/core/profiles/services/ProfileService";
import { MobilityPriceQuoteService } from "@/core/pricing/services/MobilityPriceQuoteService";
import { toast } from "sonner";
import {
  getRideById,
  getRideDeliveryGuardContext,
  getUserDeliveries,
} from "@/core/mobility/services/mobility.queries";
import { RideOperationalService } from "@/core/mobility/core/RideOperationalService";
import { isOpenRideStatus } from "@/core/mobility/core/RideLifecycleStatus";
import { logger } from "@/shared/utils/logger";
import { useRideRealtime } from "./useRideRealtime";
import { buildFailedDeliveryMetadata } from "@/modules/mobility/utils/failedDelivery";
import { isDeliveryRideOfSource } from "@/core/mobility/services/deliverySourceFilter";
import {
  resolveDeliveryActionBlock,
  resolveDeliveryAuthorizationBlock,
  resolveDeliveryCreateBlock,
  resolveEffectiveAuthorizationSourceId,
} from "@/core/mobility/services/deliveryActionGuard";
import type { RideRequest } from "@/core/mobility/types/types";
import {
  MOBILITY_QUERY_KEYS,
  TIMEOUTS,
  type SourceType,
  type PackageSize,
} from "@/core/mobility/constants";

export interface CreateDeliveryData {
  pickupAddressId: string;
  dropoffAddressId: string;
  pickupLocationId: string;
  dropoffLocationId: string;
  originLat: number;
  originLng: number;
  destinationLat: number;
  destinationLng: number;
  recipientName: string;
  recipientPhone?: string;
  deliveryNotes?: string;
  packageDescription?: string;
  packageSize?: PackageSize;
  sourceType: SourceType;
  sourceId?: string;
  authorizationSourceId?: string;
  paymentMethod?: string;
  observation?: string;
  origin?: string;
  destination?: string;
}

export interface DeliveryProof {
  photo_url?: string;
  code?: string;
  observation?: string;
}

export function useDelivery(
  sourceType: SourceType,
  sourceId?: string,
  authorizationSourceId?: string,
) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeDelivery, setActiveDelivery] = useState<RideRequest | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    data: deliveries = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
    queryFn: async () => {
      if (!user) return [];
      // Projecao minima (onda entregas-12): a consulta ja volta
      // recortada por modo/origem no servidor (getUserDeliveries);
      // o filtro fail-closed segue como defesa sobre o que volta —
      // linha fora do contrato (mapper sujo, RPC futura) nao entra.
      const all = await getUserDeliveries(user.id, sourceType, sourceId);
      const filtered = all.filter((r: RideRequest) =>
        isDeliveryRideOfSource(r, sourceType, sourceId),
      );
      const active = filtered.find((r: RideRequest) => isOpenRideStatus(r.status));
      setActiveDelivery(active ?? null);
      return filtered;
    },
    enabled: !!user,
    staleTime: TIMEOUTS.CACHE_STALE_TIME_MEDIUM,
  });

  useRideRealtime({
    rideId: activeDelivery?.id,
    userType: "passenger",
    enabled: Boolean(activeDelivery),
    onEvent: (event) => {
      queryClient.invalidateQueries({
        queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
      });

      if (activeDelivery?.id === event.rideId) {
        getRideById(event.rideId).then((updated) => {
          setActiveDelivery(
            updated && isOpenRideStatus(updated.status) ? updated : null,
          );
        });
      }

      switch (event.type) {
        case "driver_assigned":
          toast.success("Motoboy encontrado! Aguardando confirmacao...");
          break;
        case "driver_accepted":
          toast.success("Motoboy a caminho para coleta!");
          break;
        case "in_delivery":
          toast.info("Entrega em rota para o destino");
          break;
        case "delivered":
        case "completed":
          toast.success("Entrega concluida");
          setActiveDelivery(null);
          break;
        case "cancelled":
          toast.info("Entrega cancelada.");
          setActiveDelivery(null);
          break;
        case "expired":
          toast.error("Nenhum motoboy disponivel. Tente novamente.");
          setActiveDelivery(null);
          break;
      }
    },
  });

  // Portao das acoes de escrita (onda entregas-6): nenhuma mutacao
  // roda sobre um rideId sem conferir que a corrida existe e e
  // entrega (motoboy) DESTA origem. Sem isso, um id velho de outro
  // contexto cancelava/confirmava a entrega alheia — a leitura ja
  // era recortada por origem desde a onda 1, a escrita nao era.
  // A conferencia le so a projecao minima de guarda (onda
  // entregas-13: modo/origem normalizados, 3 colunas) — o read model
  // completo segue sendo o contrato do realtime acima, que monta o
  // estado da entrega ativa.
  const guardDeliveryAction = useCallback(
    async (rideId: string): Promise<string | null> => {
      const ride = await getRideDeliveryGuardContext(rideId);
      const block = resolveDeliveryActionBlock(ride, sourceType, sourceId);
      if (block) toast.error(block);
      return block;
    },
    [sourceType, sourceId],
  );

  const createDelivery = useCallback(
    async (data: CreateDeliveryData, confirmQuote?: ConfirmQuote) => {
      if (!user) return { success: false, error: "Usuario nao autenticado." };

      // Portao de origem da criacao (onda entregas-7): a origem do
      // payload tem de ser exatamente a origem declarada neste hook.
      // Sem isso, o requestDelivery do useMotoboy criava a entrega
      // sob a origem de outro contexto (ver deliveryActionGuard).
      const createBlock = resolveDeliveryCreateBlock(
        data.sourceType,
        data.sourceId,
        sourceType,
        sourceId,
      );
      if (createBlock) {
        toast.error(createBlock);
        return { success: false, error: createBlock };
      }

      // Portao da autoridade da criacao (onda entregas-8): quando o
      // contexto declara a autoridade (authorizationSourceId = a
      // empresa dona do pedido), o payload nao pode carregar a
      // autoridade de outro contexto; sem autoridade no payload, a
      // declarada no hook e a enviada (ver deliveryActionGuard).
      const authorizationBlock = resolveDeliveryAuthorizationBlock(
        data.authorizationSourceId,
        authorizationSourceId,
      );
      if (authorizationBlock) {
        toast.error(authorizationBlock);
        return { success: false, error: authorizationBlock };
      }

      setIsSubmitting(true);

      try {
        const passengerProfile =
          (await profileService.getProfileByType(user.id, "personal")) ||
          (await profileService.getActiveProfile(user.id));

        if (!passengerProfile?.id) {
          const profileError = "Perfil do solicitante nao encontrado.";
          toast.error(profileError);
          return { success: false, error: profileError };
        }

        let quote;
        try {
          quote = await MobilityPriceQuoteService.issue({
            passengerProfileId: passengerProfile.id,
            mode: "motoboy",
            pickupAddressId: data.pickupAddressId,
            dropoffAddressId: data.dropoffAddressId,
          });
        } catch (pricingError) {
          logger.error(
            "useDelivery.createDelivery - server-owned pricing unavailable",
            pricingError as Error,
          );
          const pricingMessage =
            "A precificacao comercial da entrega ainda nao esta disponivel.";
          toast.error(pricingMessage);
          return { success: false, error: pricingMessage };
        }

        // O valor aparece antes do pedido existir. Desistir aqui nao e erro.
        if (confirmQuote && !(await confirmQuote(quote))) {
          return { success: false };
        }

        const result = await RideOperationalService.createDelivery({
          priceQuoteId: quote.quote_id,
          origin: data.origin,
          destination: data.destination,
          sourceType: data.sourceType,
          sourceId: data.sourceId,
          authorizationSourceId: resolveEffectiveAuthorizationSourceId(
            data.authorizationSourceId,
            authorizationSourceId,
          ),
          recipientName: data.recipientName,
          recipientPhone: data.recipientPhone,
          deliveryNotes: data.deliveryNotes,
          packageDescription: data.packageDescription,
          packageSize: data.packageSize,
          paymentMethod: data.paymentMethod,
          observation: data.observation,
        });

        if (result.success) {
          toast.success("Entrega solicitada! Buscando motoboy...");
          queryClient.invalidateQueries({
            queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user.id),
          });
        } else {
          toast.error(getFriendlyErrorMessage(result.error, "Erro ao solicitar entrega."));
        }

        return result;
      } catch (error) {
        logger.error("useDelivery.createDelivery", error as Error);
        toast.error("Erro inesperado ao solicitar entrega.");
        return { success: false, error: getFriendlyErrorMessage(error, "Erro inesperado ao solicitar entrega.") };
      } finally {
        setIsSubmitting(false);
      }
    },
    [user, queryClient, sourceType, sourceId, authorizationSourceId],
  );

  const cancelDelivery = useCallback(
    async (rideId: string, reason?: string) => {
      if (!user) return { success: false, error: "Usuario nao autenticado." };

      const block = await guardDeliveryAction(rideId);
      if (block) return { success: false, error: block };

      const passengerProfile =
        (await profileService.getProfileByType(user.id, "personal")) ||
        (await profileService.getActiveProfile(user.id));

      if (!passengerProfile?.id) {
        const profileError = "Perfil do solicitante nao encontrado.";
        toast.error(profileError);
        return { success: false, error: profileError };
      }

      const result = await RideOperationalService.cancelRide({
        rideId,
        cancelledBy: "passenger",
        profileId: passengerProfile.id,
        reason: reason || "Entrega cancelada pelo solicitante",
      });

      if (result.success) {
        toast.info("Entrega cancelada.");
        setActiveDelivery(null);
        queryClient.invalidateQueries({
          queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user.id),
        });
      } else {
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao cancelar entrega."));
      }

      return result;
    },
    [queryClient, sourceType, sourceId, user, guardDeliveryAction],
  );

  const confirmPickup = useCallback(
    async (rideId: string, driverProfileId: string) => {
      const block = await guardDeliveryAction(rideId);
      if (block) return { success: false, error: block };
      const result = await RideOperationalService.confirmPickup(rideId, driverProfileId);
      if (result.success) {
        toast.success("Coleta confirmada! Iniciando entrega...");
        queryClient.invalidateQueries({
          queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
        });
      } else {
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao confirmar coleta."));
      }
      return result;
    },
    [queryClient, sourceType, sourceId, user, guardDeliveryAction],
  );

  const startDelivery = useCallback(
    async (rideId: string, driverProfileId: string) => {
      const block = await guardDeliveryAction(rideId);
      if (block) return { success: false, error: block };
      const result = await RideOperationalService.startDelivery(rideId, driverProfileId);
      if (result.success) {
        toast.success("Em rota de entrega!");
        queryClient.invalidateQueries({
          queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
        });
      } else {
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao iniciar entrega."));
      }
      return result;
    },
    [queryClient, sourceType, sourceId, user, guardDeliveryAction],
  );

  const confirmDelivery = useCallback(
    async (rideId: string, driverProfileId: string, proof: DeliveryProof) => {
      const block = await guardDeliveryAction(rideId);
      if (block) return { success: false, error: block };
      const result = await RideOperationalService.confirmDelivery(rideId, driverProfileId, proof);
      if (result.success) {
        toast.success("Entrega confirmada!");
        setActiveDelivery(null);
        queryClient.invalidateQueries({
          queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
        });
      } else {
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao confirmar entrega."));
      }
      return result;
    },
    [queryClient, sourceType, sourceId, user, guardDeliveryAction],
  );

  const failDelivery = useCallback(
    async (rideId: string, driverProfileId: string, reason: string) => {
      const block = await guardDeliveryAction(rideId);
      if (block) return { success: false, error: block };
      const metadata = buildFailedDeliveryMetadata(reason);
      const result = await RideOperationalService.failDelivery(rideId, driverProfileId, metadata);
      if (result.success) {
        toast.error("Falha na entrega registrada.");
        setActiveDelivery(null);
        queryClient.invalidateQueries({
          queryKey: MOBILITY_QUERY_KEYS.deliveries(sourceType, sourceId || user?.id || ""),
        });
      } else {
        toast.error(getFriendlyErrorMessage(result.error, "Erro ao registrar falha."));
      }
      return result;
    },
    [queryClient, sourceType, sourceId, user, guardDeliveryAction],
  );

  return {
    deliveries,
    activeDelivery,
    isLoading,
    isSubmitting,
    createDelivery,
    cancelDelivery,
    confirmPickup,
    startDelivery,
    confirmDelivery,
    failDelivery,
    refetch,
  };
}
