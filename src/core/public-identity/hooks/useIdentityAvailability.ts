/**
 * useIdentityAvailability
 * Hook compartilhado de disponibilidade de identificador público.
 * Consome PublicIdentityService - zero validação local.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { PublicIdentityService } from '@/core/public-identity/services/PublicIdentityService';
import { createSearchRequestGate } from '@/shared/utils/searchRequestGate';
import type { EntityType, AvailabilityResult } from '@/core/public-identity/domain/types';
import { IDENTITY_MESSAGES } from '@/core/public-identity/domain/messages';

export interface UseIdentityAvailabilityOptions {
  entityType: EntityType;
  /** ID da entidade atual (para excluir da checagem ao editar) */
  excludeEntityId?: string;
  /** Debounce em ms. Default: 400 */
  debounceMs?: number;
}

export interface UseIdentityAvailabilityReturn {
  result: AvailabilityResult | null;
  isChecking: boolean;
  /** Dispara checagem manual (útil em submit) */
  check: (identifier: string) => Promise<AvailabilityResult | null>;
  checkDebounced: (identifier: string) => void;
  reset: () => void;
}

export function useIdentityAvailability({
  entityType,
  excludeEntityId,
  debounceMs = 400,
}: UseIdentityAvailabilityOptions): UseIdentityAvailabilityReturn {
  const [result, setResult] = useState<AvailabilityResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestIdentifier = useRef<string>('');
  // Portão anti-obsoleto: resposta de checagem anterior (rede lenta)
  // não sobrescreve a do identificador atual, nem repovoa após
  // reset/desmontar, nem apaga o loading da checagem mais nova.
  const gateRef = useRef(createSearchRequestGate());

  const check = useCallback(
    async (identifier: string): Promise<AvailabilityResult | null> => {
      if (!identifier.trim()) {
        gateRef.current.invalidate();
        setResult(null);
        setIsChecking(false);
        return null;
      }
      const token = gateRef.current.begin();
      setIsChecking(true);
      try {
        const r = await PublicIdentityService.checkAvailability({
          identifier,
          entityType,
          excludeEntityId,
        });
        if (gateRef.current.isCurrent(token)) setResult(r);
        return r;
      } catch {
        // Erro de verificação ≠ ocupado e ≠ livre: resultado 'error'
        // explícito para a tela dizer que não confirmou (antes: null
        // silencioso, que o primeiro acesso lia como "não disponível"
        // e o cadastro lia como "sem impedimento").
        const errorResult: AvailabilityResult = {
          status: 'error',
          identifier,
          message: IDENTITY_MESSAGES.infra_error,
        };
        if (gateRef.current.isCurrent(token)) setResult(errorResult);
        return errorResult;
      } finally {
        if (gateRef.current.isCurrent(token)) setIsChecking(false);
      }
    },
    [entityType, excludeEntityId],
  );

  /** Versão debounced - chamada ao digitar */
  const checkDebounced = useCallback(
    (identifier: string) => {
      latestIdentifier.current = identifier;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (!identifier.trim()) {
        gateRef.current.invalidate();
        setResult(null);
        setIsChecking(false);
        return;
      }
      setIsChecking(true);
      timerRef.current = setTimeout(async () => {
        if (latestIdentifier.current !== identifier) return;
        await check(identifier);
      }, debounceMs);
    },
    [check, debounceMs],
  );

  const reset = useCallback(() => {
    gateRef.current.invalidate();
    setResult(null);
    setIsChecking(false);
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  useEffect(() => () => {
    gateRef.current.invalidate();
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  return { result, isChecking, check, checkDebounced, reset };
}

// Exporta versão debounced como default de uso em inputs
export { useIdentityAvailability as default };
