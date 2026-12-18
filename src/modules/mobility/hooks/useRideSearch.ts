/**
 * useRideSearch - Hook para passageiros acompanharem busca de motorista
 *
 * Monitora o progresso da busca em tempo real e notifica quando
 * motorista e encontrado, aceita ou corrida expira.
 */
import { logger } from '@/shared/utils/logger';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isCancelledRideStatus,
  toCanonicalRideState,
} from '@/core/mobility/core/RideLifecycleStatus';
import { RIDE_STATE } from '@/core/mobility/core/RideStateMachine';
import { getRideById } from '@/core/mobility/services/mobility.queries';
import { useRideRealtime } from './useRideRealtime';

export interface RideSearchStatus {
  rideId: string;
  rideState?: string;
  status:
    | 'searching'
    | 'driver_found'
    | 'driver_accepted'
    | 'in_progress'
    | 'completed'
    | 'expired'
    | 'cancelled'
    | 'failed'
    | 'unknown';
  driverProfileId?: string;
  message: string;
  timestamp: string;
}

interface UseRideSearchOptions {
  rideId?: string;
  enabled?: boolean;
  onStatusChange?: (status: RideSearchStatus) => void;
}

type SearchStatusInput = Pick<RideSearchStatus, 'status'> & {
  message?: string;
};

/**
 * Classifica o estado bruto da corrida para a tela de busca do passageiro.
 *
 * Fail-closed (onda 321B): estado ausente, desconhecido ou legado nao
 * resolvido (`driver_arrived`) nunca e chutado como busca/aceite — vira
 * `unknown` honesto. Estados de entrega tambem nao viram sucesso de
 * passageiro: `failed_delivery` e falha (antes caia em `driver_accepted`,
 * "Motorista confirmou!") e `delivered` e marco transitorio de auditoria
 * fechado para `completed` na mesma transacao, entao nao afirma conclusao
 * antes da prova. Aliases legados deterministicos sao canonicalizados pelo
 * SSOT (`pending`/`accepted`/`passenger_on_board`).
 */
export function classifyRideSearchStatus(
  status: string | null | undefined,
): SearchStatusInput {
  if (isCancelledRideStatus(status)) {
    return { status: 'cancelled' };
  }

  const canonical = toCanonicalRideState(status);
  if (!canonical) {
    return {
      status: 'unknown',
      message: 'Nao foi possivel confirmar o estado da corrida.',
    };
  }

  switch (canonical) {
    case RIDE_STATE.REQUESTED:
    case RIDE_STATE.SEARCHING_DRIVER:
      return { status: 'searching' };
    // Atribuicao e apenas uma oferta: o motorista ainda nao e participante aceito.
    case RIDE_STATE.DRIVER_ASSIGNED:
      return { status: 'driver_found' };
    case RIDE_STATE.DRIVER_ACCEPTED:
    case RIDE_STATE.DRIVER_ARRIVING:
      return { status: 'driver_accepted' };
    case RIDE_STATE.PASSENGER_BOARDED:
    case RIDE_STATE.IN_PROGRESS:
      return { status: 'in_progress', message: 'Corrida iniciada.' };
    case RIDE_STATE.PICKUP_CONFIRMED:
    case RIDE_STATE.IN_DELIVERY:
      return { status: 'in_progress', message: 'Entrega em andamento.' };
    case RIDE_STATE.DELIVERED:
      return {
        status: 'unknown',
        message: 'Entrega registrada; aguardando confirmacao final.',
      };
    case RIDE_STATE.FAILED_DELIVERY:
      return { status: 'failed', message: 'A entrega falhou.' };
    case RIDE_STATE.COMPLETED:
      return { status: 'completed', message: 'Corrida concluida.' };
    case RIDE_STATE.EXPIRED:
      return { status: 'expired' };
    case RIDE_STATE.FAILED:
      return { status: 'failed', message: 'Corrida encerrada por falha.' };
    case RIDE_STATE.CANCELLED_BY_PASSENGER:
    case RIDE_STATE.CANCELLED_BY_DRIVER:
      return { status: 'cancelled' };
  }
}

export function useRideSearch(options: UseRideSearchOptions) {
  const { rideId, enabled = true, onStatusChange } = options;

  const [searchStatus, setSearchStatus] = useState<RideSearchStatus | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const onStatusChangeRef = useRef(onStatusChange);

  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
  }, [onStatusChange]);

  const updateStatus = useCallback((
    status: RideSearchStatus['status'],
    driverProfileId?: string,
    message?: string,
    rideState?: string,
  ) => {
    const newStatus: RideSearchStatus = {
      rideId: rideId || '',
      rideState,
      status,
      driverProfileId,
      message: message || getDefaultMessage(status),
      timestamp: new Date().toISOString(),
    };

    setSearchStatus(newStatus);
    setIsSearching(status === 'searching' || status === 'driver_found');
    onStatusChangeRef.current?.(newStatus);

    logger.info('Ride search status updated', newStatus);
  }, [rideId]);

  const updateFromRideState = useCallback((
    rideState: string | null | undefined,
    driverProfileId?: string,
  ) => {
    // Estado nao provado substitui o anterior: manter um "procurando"
    // velho afirmaria busca em andamento sem prova (erro != vazio).
    const next = classifyRideSearchStatus(rideState);
    updateStatus(next.status, driverProfileId, next.message, rideState ?? undefined);
  }, [updateStatus]);

  useRideRealtime({
    rideId,
    userType: 'passenger',
    enabled: enabled && !!rideId,
    onEvent: (event) => {
      updateFromRideState(event.newState, event.driverProfileId);
    },
  });

  useEffect(() => {
    if (!enabled || !rideId) return;

    let isCurrent = true;

    const loadInitialStatus = async () => {
      try {
        const ride = await getRideById(rideId);
        if (!isCurrent) return;
        if (!ride) {
          // getRideById devolve null tanto para erro quanto para ausencia:
          // nao da para afirmar cancelamento nem busca — estado honesto.
          logger.warn('Failed to load ride status', { rideId });
          updateStatus(
            'unknown',
            undefined,
            'Nao foi possivel carregar o estado da corrida. Isso nao significa que ela foi cancelada.',
          );
          return;
        }

        updateFromRideState(ride.status, ride.driver_profile_id);
      } catch (err) {
        if (isCurrent) {
          logger.error('Error loading ride status', err as Error);
          updateStatus(
            'unknown',
            undefined,
            'Nao foi possivel carregar o estado da corrida. Isso nao significa que ela foi cancelada.',
          );
        }
      }
    };

    void loadInitialStatus();

    return () => {
      isCurrent = false;
    };
  }, [enabled, rideId, updateFromRideState, updateStatus]);

  return {
    searchStatus,
    isSearching,
  };
}

function getDefaultMessage(status: RideSearchStatus['status']): string {
  switch (status) {
    case 'searching':
      return 'Procurando motorista disponivel...';
    case 'driver_found':
      return 'Motorista encontrado! Aguardando confirmacao...';
    case 'driver_accepted':
      return 'Motorista confirmou! Preparando corrida...';
    case 'in_progress':
      return 'Corrida iniciada.';
    case 'completed':
      return 'Corrida concluida.';
    case 'expired':
      return 'Nao encontramos motorista disponivel. Tente novamente.';
    case 'cancelled':
      return 'Corrida cancelada.';
    case 'failed':
      return 'Corrida encerrada por falha.';
    case 'unknown':
      return 'Nao foi possivel confirmar o estado da corrida.';
    default:
      return '';
  }
}
