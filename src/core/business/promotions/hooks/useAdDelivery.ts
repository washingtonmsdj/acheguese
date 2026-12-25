/**
 * useAdDelivery
 *
 * Hook principal para entrega de anúncios.
 * Consome AdDeliveryService e expõe o resultado para componentes.
 *
 * Uso:
 *   const { campaign, resolutionSource, isLoading } = useAdDelivery('feed_sponsored');
 *   const { campaign } = useAdDelivery('sidebar_widget', profile?.primary_location_id);
 */

import { useQuery } from '@tanstack/react-query';
import { useActiveTerritory } from '@/core/location/hooks/useActiveTerritory';
import { adDeliveryService } from '../services';
import type { AdPlacementKey, AdCampaignWithTargets, AdResolutionResult } from '../types';

interface UseAdDeliveryOptions {
  /** primary_location_id do perfil para fallback quando não há localização ativa */
  fallbackLocationId?: string | null;
  /** Desabilitar a query manualmente */
  enabled?: boolean;
}

const AD_DELIVERY_STALE_MS = 30 * 60 * 1000; // 30 minutos

function campaignEndsAtMs(campaign: AdCampaignWithTargets | null | undefined): number | null {
  if (!campaign?.ends_at) return null;
  const endsAtMs = Date.parse(campaign.ends_at);
  return Number.isFinite(endsAtMs) ? endsAtMs : null;
}

/**
 * Revalidacao na fronteira da janela paga: sem isto, o cache de 30 min
 * seguia entregando a campanha depois do ends_at (tela aberta ou
 * remontada dentro do staleTime) ate algum gatilho externo refazer a
 * query. Com data final conhecida, revalida logo apos o fim (teto de
 * 30 min p/ fim distante, mesmo ritmo do staleTime); sem data final ou
 * sem campanha, nenhum timer proprio.
 */
export function adDeliveryRefetchIntervalMs(
  campaign: AdCampaignWithTargets | null | undefined,
  nowMs: number = Date.now(),
): number | false {
  const endsAtMs = campaignEndsAtMs(campaign);
  if (endsAtMs === null) return false;
  const remainingMs = endsAtMs - nowMs;
  if (remainingMs <= 0) return 1000; // encerrada no cache: buscar a proxima ja
  return Math.min(remainingMs + 250, AD_DELIVERY_STALE_MS);
}

interface UseAdDeliveryReturn {
  campaign: AdCampaignWithTargets | null;
  resolutionSource: AdResolutionResult['resolution_source'];
  isLoading: boolean;
  error: Error | null;
  /** Indica se há localização ativa (district ou city) */
  hasActiveLocation: boolean;
  /** ID da localização ativa */
  activeLocationId: string | null;
}

export function useAdDelivery(
  placement_key: AdPlacementKey,
  options: UseAdDeliveryOptions = {}
): UseAdDeliveryReturn {
  const { fallbackLocationId = null, enabled = true } = options;

  // Assina o store territorial (SSOT useActiveTerritory): ler o store
  // sem assinatura congelava a queryKey no território do primeiro
  // render — trocar de cidade/bairro seguia exibindo a campanha
  // segmentada do território anterior até remontar ou expirar o cache.
  const { activeLocation } = useActiveTerritory();
  const activeLocationId = activeLocation?.id ?? null;
  const hasActiveLocation = activeLocation !== null;

  const { data, isLoading, error } = useQuery({
    // Cache por placement + localização ativa + fallback
    queryKey: ['ads', placement_key, activeLocationId, fallbackLocationId],
    queryFn: () => adDeliveryService.getAdForPlacement(placement_key, fallbackLocationId),
    enabled,
    staleTime: AD_DELIVERY_STALE_MS,
    gcTime: 60 * 60 * 1000,
    refetchInterval: (query) => adDeliveryRefetchIntervalMs(query.state.data?.campaign),
  });

  // Janela encerrada nunca e entregue, nem vinda de cache ainda fresco:
  // o ends_at conhecido prova o fim; a revalidacao acima busca a proxima.
  const endsAtMs = campaignEndsAtMs(data?.campaign);
  const windowClosed = endsAtMs !== null && endsAtMs <= Date.now();

  return {
    campaign: windowClosed ? null : (data?.campaign ?? null),
    resolutionSource: windowClosed ? 'none' : (data?.resolution_source ?? 'none'),
    isLoading,
    error: error as Error | null,
    hasActiveLocation,
    activeLocationId,
  };
}
