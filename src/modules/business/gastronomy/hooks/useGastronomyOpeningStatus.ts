/**
 * useGastronomyOpeningStatus — Status de abertura em tempo real
 *
 * Reutiliza OpeningHoursService do SSOT de business.
 * Atualiza a cada minuto para refletir mudanças de horário.
 */

import { useState, useEffect } from 'react';
import { OpeningHoursService } from '@/core/business/services/OpeningHoursService';
import type { GastronomyBusiness } from '../types';

export interface GastronomyOpeningStatus {
  // Tri-estado (onda 22): null = horario nao informado.
  isOpen: boolean | null;
  statusText: string;
  dotColor: 'green' | 'red' | 'yellow' | 'gray';
  closingTime: string | null;
}

export function computeGastronomyOpeningStatus(
  business: GastronomyBusiness,
): GastronomyOpeningStatus {
  const result = OpeningHoursService.calculateStatus(
    business.horario_funcionamento,
  );

  if (result.is_open === null) {
    return {
      isOpen: null,
      statusText: result.status_text,
      dotColor: 'gray',
      closingTime: null,
    };
  }

  if (result.is_open) {
    return {
      isOpen: true,
      statusText: 'Aberto agora',
      dotColor: 'green',
      closingTime: result.next_change?.time ?? null,
    };
  }

  if (result.next_change?.action === 'opens') {
    return {
      isOpen: false,
      statusText: result.status_text,
      dotColor: 'yellow',
      closingTime: null,
    };
  }

  return {
    isOpen: false,
    statusText: result.status_text,
    dotColor: 'red',
    closingTime: null,
  };
}

export function useGastronomyOpeningStatus(
  business: GastronomyBusiness | null | undefined,
): GastronomyOpeningStatus | null {
  const [status, setStatus] = useState<GastronomyOpeningStatus | null>(
    business ? computeGastronomyOpeningStatus(business) : null,
  );

  useEffect(() => {
    if (!business) {
      setStatus(null);
      return;
    }

    setStatus(computeGastronomyOpeningStatus(business));

    // Recalcular a cada minuto
    const interval = setInterval(() => {
      setStatus(computeGastronomyOpeningStatus(business));
    }, 60_000);

    return () => clearInterval(interval);
  }, [business]);

  return status;
}
