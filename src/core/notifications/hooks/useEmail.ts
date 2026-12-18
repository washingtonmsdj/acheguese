/**
 * useEmail Hook
 *
 * React query facade for the authenticated user's email delivery history.
 * Password recovery belongs to AuthService; MFA recovery codes never transit
 * through the email notification channel.
 *
 * Contagem regressiva: rate limit (429) e horário silencioso (403
 * quiet_hours) chegam como EmailDeliveryError.retryAfterSeconds. O hook
 * registra o prazo absoluto, expõe os segundos restantes pra UI desabilitar
 * as ações e persiste o prazo em sessionStorage (por usuário) — recarregar
 * a página não zera a espera nem libera tentativa antes da janela abrir.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  EmailService,
  EmailDeliveryError,
  type EmailLogsPage,
} from '../services/EmailService';
import { retryCountdownRemaining } from '../utils/pushRetryAfter';
import {
  clearRetryDeadline,
  readRetryDeadline,
  writeRetryDeadline,
} from '../utils/retryDeadlineStorage';

const RETRY_CHANNEL = 'email';

export function useEmail(userId?: string) {
  const {
    data: emailLogsPage,
    isLoading: isLoadingLogs,
    error: logsError,
    refetch: refetchLogs,
  } = useQuery<EmailLogsPage>({
    queryKey: ['email-logs', userId],
    queryFn: () =>
      userId
        ? EmailService.getEmailLogsPage(userId)
        : Promise.resolve({ logs: [], hasMore: false }),
    enabled: !!userId,
    staleTime: 1000 * 60 * 5,
  });

  // O prazo carrega o dono junto do valor: prazo de outra conta nunca
  // aparece na tela nem é limpo como se fosse da conta ativa.
  const [retryDeadline, setRetryDeadline] = useState<{
    ownerProfileId: string | undefined;
    deadlineMs: number | null;
  }>(() => ({
    ownerProfileId: userId,
    deadlineMs: readRetryDeadline(RETRY_CHANNEL, userId),
  }));
  const [retryNowMs, setRetryNowMs] = useState(() => Date.now());
  const activeUserIdRef = useRef(userId);
  activeUserIdRef.current = userId;
  const retryCountdownSeconds = retryCountdownRemaining(
    retryDeadline.ownerProfileId === userId ? retryDeadline.deadlineMs : null,
    retryNowMs,
  );
  const isRetryCoolingDown = retryCountdownSeconds > 0;

  // Troca de conta na mesma aba: restaura o prazo da conta nova, nunca
  // herda a espera da anterior.
  useEffect(() => {
    setRetryNowMs(Date.now());
    setRetryDeadline({
      ownerProfileId: userId,
      deadlineMs: readRetryDeadline(RETRY_CHANNEL, userId),
    });
  }, [userId]);

  useEffect(() => {
    if (!isRetryCoolingDown) {
      if (
        retryDeadline.deadlineMs !== null &&
        retryDeadline.ownerProfileId === userId
      ) {
        setRetryDeadline({ ownerProfileId: userId, deadlineMs: null });
        clearRetryDeadline(RETRY_CHANNEL, userId);
      }
      return;
    }
    const timer = window.setInterval(() => setRetryNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [isRetryCoolingDown, retryDeadline, userId]);

  // Quem enviou é o dono do prazo: persiste sempre para ele, mas a
  // contagem só liga na tela se ele ainda for a conta ativa. Sem isso, um
  // 429 em voo da conta anterior travava a tela da conta nova (e o prazo
  // salvo dela era apagado quando a espera alheia expirava).
  const registerRetry = useCallback(
    (ownerProfileId: string, error: unknown): boolean => {
      if (
        error instanceof EmailDeliveryError &&
        error.retryAfterSeconds !== null &&
        error.retryAfterSeconds > 0
      ) {
        const nowMs = Date.now();
        const deadlineMs = nowMs + error.retryAfterSeconds * 1000;
        writeRetryDeadline(RETRY_CHANNEL, ownerProfileId, deadlineMs, nowMs);
        if (activeUserIdRef.current === ownerProfileId) {
          setRetryNowMs(nowMs);
          setRetryDeadline({ ownerProfileId: ownerProfileId, deadlineMs });
        }
        return true;
      }
      return false;
    },
    [],
  );

  const withRetryCountdown = useCallback(
    <Args extends [string, ...unknown[]]>(
      send: (...args: Args) => Promise<void>,
    ): ((...args: Args) => Promise<void>) =>
      async (...args: Args) => {
        try {
          await send(...args);
        } catch (error) {
          registerRetry(args[0], error);
          throw error;
        }
      },
    [registerRetry],
  );

  return {
    emailLogs: emailLogsPage?.logs ?? [],
    // Truncamento da janela (50) nunca silencioso: a página avisa e as
    // contagens deixam de fingir total do histórico inteiro.
    hasMoreEmailLogs: emailLogsPage?.hasMore ?? false,
    isLoadingLogs,
    logsError,
    refetchLogs,
    retryCountdownSeconds,
    isRetryCoolingDown,

    // Valid authenticated self-email operations only.
    sendWelcomeEmail: withRetryCountdown((uid: string, email: string, name: string) => EmailService.sendWelcomeEmail(uid, email, name)),
    sendMFASetupConfirmationEmail: withRetryCountdown(
      (uid: string, email: string) => EmailService.sendMFASetupConfirmationEmail(uid, email),
    ),
    sendNewDeviceLoginEmail: withRetryCountdown(
      (uid: string, email: string, device: { name: string; location: string; ip: string; timestamp: string }) => EmailService.sendNewDeviceLoginEmail(uid, email, device),
    ),
    sendSecurityAlertEmail: withRetryCountdown(
      (uid: string, email: string, alert: { type: string; description: string; timestamp: string; action: string }) => EmailService.sendSecurityAlertEmail(uid, email, alert),
    ),
  };
}
