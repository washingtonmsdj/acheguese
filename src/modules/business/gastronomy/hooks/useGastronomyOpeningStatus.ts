/**
 * useGastronomyOpeningStatus — Status de abertura em tempo real
 *
 * Mesmo SSOT do filtro aberto-agora e do card
 * (`openingHoursHelpers` sobre `horario_funcionamento` da empresa).
 * Horario nao informado devolve `null` — a tela nao afirma fechado
 * sem dado. Atualiza a cada minuto.
 */

import { useState, useEffect } from 'react';
import {
  getOpeningStatus,
} from '@/core/business/utils/openingHoursHelpers';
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
  const result = getOpeningStatus(business.horario_funcionamento);

  if (result.isOpen === null) {
    return {
      isOpen: null,
      statusText: result.message,
      dotColor: 'gray',
      closingTime: null,
    };
  }

  if (result.isOpen) {
    const closingTime = result.nextChange?.replace('Fecha às ', '') ?? null;
    return {
      isOpen: true,
      statusText: 'Aberto agora',
      dotColor: 'green',
      closingTime,
    };
  }

  if (result.nextChange) {
    return {
      isOpen: false,
      statusText: result.nextChange,
      dotColor: 'yellow',
      closingTime: null,
    };
  }

  return {
    isOpen: false,
    statusText: result.message,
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
