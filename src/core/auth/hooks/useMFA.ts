/**
 * useMFA Hook
 *
 * Hook para gerenciar MFA (Multi-Factor Authentication).
 */
import { logger } from '@/shared/utils/logger';
import { useState, useEffect, useRef } from 'react';
import { SessionState } from '@/core/session/state/SessionState';
import { mfaService, type MFAStatus, type MFARequirement, type MFAEnrollmentData, type MFAAssurance } from '../services/MFAService';
import { getAuthErrorMessage } from '../utils/authMessages';

function currentSessionUserId(): string | null {
  return SessionState.getState().user?.id ?? null;
}

interface AccountBound<T> {
  userId: string;
  value: T;
}

/**
 * MFA state and operations belong to one account. Everything read or
 * executed here is bound to the SessionState user id (the session SSOT):
 * when the account changes or the session ends while this hook stays
 * mounted, the previous account's status/requirement/error stop being
 * exposed immediately, in-flight reads for it are discarded, operations
 * started for it never report success (or hand over an enrollment secret)
 * in the new account's context, and single-flight sharing never crosses
 * accounts. Without a user nothing is fetched and the requirement stays
 * unresolved — fail-closed, never "not required".
 */
export function useMFA() {
  const [status, setStatus] = useState<AccountBound<MFAStatus> | null>(null);
  const [requirement, setRequirement] =
    useState<AccountBound<MFARequirement> | null>(null);
  const [assurance, setAssurance] =
    useState<AccountBound<MFAAssurance> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AccountBound<string> | null>(null);
  const [sessionUserId, setSessionUserId] = useState<string | null>(
    currentSessionUserId,
  );
  const mountedRef = useRef(true);
  const loadStatusRequestIdRef = useRef(0);
  const startEnrollmentInFlightRef = useRef<{
    userId: string;
    promise: Promise<MFAEnrollmentData | null>;
  } | null>(null);
  const verifyAndEnableInFlightRef = useRef<{
    userId: string;
    key: string;
    promise: Promise<boolean>;
  } | null>(null);
  const disableInFlightRef = useRef<{
    userId: string;
    factorId: string;
    promise: Promise<boolean>;
  } | null>(null);

  const isAccountCurrent = (userId: string) =>
    mountedRef.current && currentSessionUserId() === userId;

  const loadStatus = async () => {
    const expectedUserId = currentSessionUserId();
    const requestId = loadStatusRequestIdRef.current + 1;
    loadStatusRequestIdRef.current = requestId;

    if (expectedUserId === null) {
      if (mountedRef.current) {
        setStatus(null);
        setRequirement(null);
        setAssurance(null);
        setError(null);
        setLoading(false);
      }
      return;
    }

    const isCurrentRequest = () =>
      isAccountCurrent(expectedUserId) &&
      requestId === loadStatusRequestIdRef.current;

    if (mountedRef.current) {
      setLoading(true);
      setError(null);
      // Nunca preservar uma decisão anterior durante nova consulta. `null`
      // significa desconhecido, não "desativado" nem "dispensado".
      setStatus(null);
      setRequirement(null);
      setAssurance(null);
    }

    try {
      const [statusData, requirementData, assuranceData] = await Promise.all([
        mfaService.getMFAStatus(),
        mfaService.checkMFARequired(),
        mfaService.getAssurance(),
      ]);

      if (!isCurrentRequest()) {
        return;
      }

      setStatus({ userId: expectedUserId, value: statusData });
      setRequirement({ userId: expectedUserId, value: requirementData });
      setAssurance({ userId: expectedUserId, value: assuranceData });
    } catch (err) {
      if (!isCurrentRequest()) {
        return;
      }
      logger.error('useMFA.loadStatus', err);
      setStatus(null);
      setRequirement(null);
      setAssurance(null);
      setError({
        userId: expectedUserId,
        value: 'Erro ao carregar status de MFA',
      });
    } finally {
      if (isCurrentRequest()) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = SessionState.subscribe(() => {
      if (mountedRef.current) setSessionUserId(currentSessionUserId());
    });
    return () => {
      mountedRef.current = false;
      loadStatusRequestIdRef.current += 1;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    void loadStatus();
    // loadStatus reads the current account from the SessionState SSOT;
    // re-run whenever that account changes (including logout).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionUserId]);

  const startEnrollment = async (): Promise<MFAEnrollmentData | null> => {
    const expectedUserId = currentSessionUserId();
    if (expectedUserId === null) return null;

    const activeEnrollment = startEnrollmentInFlightRef.current;
    if (activeEnrollment) {
      // Single-flight never crosses accounts: another account's enrollment
      // (and its secret) is never handed over here.
      return activeEnrollment.userId === expectedUserId
        ? activeEnrollment.promise
        : null;
    }

    const operation = (async () => {
      try {
        setLoading(true);
        setError(null);

        // Antes de criar outro fator, reconfirmar a autoridade real. Uma falha
        // de consulta não pode ser interpretada como "MFA desativado".
        const currentStatus = await mfaService.getMFAStatus();
        if (!currentStatus) {
          throw new Error('Status de MFA indisponível');
        }
        if (!isAccountCurrent(expectedUserId)) return null;
        if (currentStatus.mfaEnabled) {
          setStatus({ userId: expectedUserId, value: currentStatus });
          throw new Error('MFA já está ativado');
        }

        const enrollmentData = await mfaService.enrollMFA();
        if (!enrollmentData) {
          throw new Error('Falha ao iniciar enrollment de MFA');
        }
        // The factor/secret belongs to the account that started the
        // enrollment; if the session changed meanwhile, never deliver it
        // into the new account's context.
        if (!isAccountCurrent(expectedUserId)) return null;
        return enrollmentData;
      } catch (err) {
        if (!isAccountCurrent(expectedUserId)) return null;
        logger.error('useMFA.startEnrollment', err);
        setError({
          userId: expectedUserId,
          value:
            'Não foi possível confirmar o estado da conta para iniciar a configuração de MFA',
        });
        return null;
      } finally {
        if (isAccountCurrent(expectedUserId)) setLoading(false);
      }
    })();

    startEnrollmentInFlightRef.current = {
      userId: expectedUserId,
      promise: operation,
    };
    try {
      return await operation;
    } finally {
      if (startEnrollmentInFlightRef.current?.promise === operation) {
        startEnrollmentInFlightRef.current = null;
      }
    }
  };

  const verifyAndEnable = async (factorId: string, code: string) => {
    const expectedUserId = currentSessionUserId();
    if (expectedUserId === null) return false;

    const key = `${factorId}:${code}`;
    const activeVerification = verifyAndEnableInFlightRef.current;
    if (activeVerification) {
      if (
        activeVerification.userId === expectedUserId &&
        activeVerification.key === key
      ) {
        return activeVerification.promise;
      }
      return false;
    }

    const operation = (async () => {
      try {
        if (mountedRef.current) {
          setLoading(true);
          setError(null);
        }

        const success = await mfaService.verifyAndEnableMFA(factorId, code);
        if (!success) throw new Error('Falha ao verificar o código de MFA');
        // Verified for the previous account is not success for this one.
        if (!isAccountCurrent(expectedUserId)) return false;

        await loadStatus();
        return isAccountCurrent(expectedUserId);
      } catch (err) {
        if (!isAccountCurrent(expectedUserId)) return false;
        logger.error('useMFA.verifyAndEnable', err);
        // So culpa o codigo quando o provedor disse isso; falha de rede/
        // sessao/desafio nao vira "codigo invalido".
        setError({
          userId: expectedUserId,
          value: getAuthErrorMessage(
            err,
            'Não foi possível verificar o código agora. Tente novamente.',
          ),
        });
        return false;
      } finally {
        if (isAccountCurrent(expectedUserId)) setLoading(false);
      }
    })();

    verifyAndEnableInFlightRef.current = {
      userId: expectedUserId,
      key,
      promise: operation,
    };
    try {
      return await operation;
    } finally {
      if (verifyAndEnableInFlightRef.current?.promise === operation) {
        verifyAndEnableInFlightRef.current = null;
      }
    }
  };

  const disable = async (factorId: string) => {
    const expectedUserId = currentSessionUserId();
    if (expectedUserId === null) return false;

    const activeDisable = disableInFlightRef.current;
    if (activeDisable) {
      if (
        activeDisable.userId === expectedUserId &&
        activeDisable.factorId === factorId
      ) {
        return activeDisable.promise;
      }
      return false;
    }

    const operation = (async () => {
      try {
        if (mountedRef.current) {
          setLoading(true);
          setError(null);
        }

        const success = await mfaService.disableMFA(factorId);
        if (!success) throw new Error('Falha ao desabilitar MFA');
        // Disabled for the previous account is not success for this one.
        if (!isAccountCurrent(expectedUserId)) return false;

        await loadStatus();
        return isAccountCurrent(expectedUserId);
      } catch (err) {
        if (!isAccountCurrent(expectedUserId)) return false;
        logger.error('useMFA.disable', err);
        setError({ userId: expectedUserId, value: 'Erro ao desabilitar MFA' });
        return false;
      } finally {
        if (isAccountCurrent(expectedUserId)) setLoading(false);
      }
    })();

    disableInFlightRef.current = {
      userId: expectedUserId,
      factorId,
      promise: operation,
    };
    try {
      return await operation;
    } finally {
      if (disableInFlightRef.current?.promise === operation) {
        disableInFlightRef.current = null;
      }
    }
  };

  /** Step-up AAL1→AAL2 (ex.: antes do unenroll fora da sessão do enrollment). */
  const verifyStepUp = async (code: string): Promise<boolean> => {
    const expectedUserId = currentSessionUserId();
    if (expectedUserId === null) return false;
    try {
      const ok = await mfaService.verifyStepUp(code);
      if (!isAccountCurrent(expectedUserId)) return false;
      if (ok) await loadStatus();
      return ok && isAccountCurrent(expectedUserId);
    } catch (err) {
      logger.error('useMFA.verifyStepUp', err);
      return false;
    }
  };

  const listFactors = async () => {
    const expectedUserId = currentSessionUserId();
    if (expectedUserId === null) return null;

    try {
      const factors = await mfaService.listMFAFactors();
      // Another account's factors are never exposed here.
      return isAccountCurrent(expectedUserId) ? factors : null;
    } catch (err) {
      if (!isAccountCurrent(expectedUserId)) return null;
      logger.error('useMFA.listFactors', err);
      setError({
        userId: expectedUserId,
        value: 'Não foi possível consultar os fatores de MFA',
      });
      return null;
    }
  };

  // A result read for another account is never exposed, not even for the
  // render between the session change and the refetch effect.
  const ownStatus =
    status !== null && status.userId === sessionUserId ? status.value : null;
  const ownRequirement =
    requirement !== null && requirement.userId === sessionUserId
      ? requirement.value
      : null;
  const ownError =
    error !== null && error.userId === sessionUserId ? error.value : null;
  const ownAssurance =
    assurance !== null && assurance.userId === sessionUserId
      ? assurance.value
      : null;

  const isMFAStatusResolved = ownStatus !== null && ownError === null;
  const isMFARequirementResolved = ownRequirement !== null && ownError === null;

  return {
    status: ownStatus,
    requirement: ownRequirement,
    loading:
      loading ||
      (sessionUserId !== null && ownStatus === null && ownError === null),
    error: ownError,
    loadStatus,
    startEnrollment,
    verifyAndEnable,
    disable,
    verifyStepUp,
    assurance: ownAssurance,
    needsStepUp: ownAssurance?.needsStepUp ?? false,
    listFactors,
    isMFAEnabled: ownStatus?.mfaEnabled ?? false,
    isMFAStatusResolved,
    isMFARequired: ownRequirement?.required ?? true,
    isMFARequirementResolved,
  };
}
