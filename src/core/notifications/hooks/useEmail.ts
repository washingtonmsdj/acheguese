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

import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  EmailService,
  EmailDeliveryError,
  type EmailLog,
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
    data: emailLogs,
    isLoading: isLoadingLogs,
    error: logsError,
    refetch: refetchLogs,
  } = useQuery<EmailLog[]>({
    queryKey: ['email-logs', userId],
    queryFn: () => (userId ? EmailService.getEmailLogs(userId) : Promise.resolve([])),
    enabled: !!userId,
    staleTime: 1000 * 60 * 5,
  });

  const [retryDeadlineMs, setRetryDeadlineMs] = useState<number | null>(() =>
    readRetryDeadline(RETRY_CHANNEL, userId),
  );
  const [retryNowMs, setRetryNowMs] = useState(() => Date.now());
  const retryCountdownSeconds = retryCountdownRemaining(
    retryDeadlineMs,
    retryNowMs,
  );
  const isRetryCoolingDown = retryCountdownSeconds > 0;

  // Troca de conta na mesma aba: restaura o prazo da conta nova, nunca
  // herda a espera da anterior.
  useEffect(() => {
    setRetryNowMs(Date.now());
    setRetryDeadlineMs(readRetryDeadline(RETRY_CHANNEL, userId));
  }, [userId]);

  useEffect(() => {
    if (!isRetryCoolingDown) {
      if (retryDeadlineMs !== null) {
        setRetryDeadlineMs(null);
        clearRetryDeadline(RETRY_CHANNEL, userId);
      }
      return;
    }
    const timer = window.setInterval(() => setRetryNowMs(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [isRetryCoolingDown, retryDeadlineMs, userId]);

  const registerRetry = useCallback(
    (error: unknown): boolean => {
      if (
        error instanceof EmailDeliveryError &&
        error.retryAfterSeconds !== null &&
        error.retryAfterSeconds > 0
      ) {
        const nowMs = Date.now();
        const deadlineMs = nowMs + error.retryAfterSeconds * 1000;
        setRetryNowMs(nowMs);
        setRetryDeadlineMs(deadlineMs);
        writeRetryDeadline(RETRY_CHANNEL, userId, deadlineMs, nowMs);
        return true;
      }
      return false;
    },
    [userId],
  );

  const withRetryCountdown = useCallback(
    <Args extends unknown[]>(
      send: (...args: Args) => Promise<void>,
    ): ((...args: Args) => Promise<void>) =>
      async (...args: Args) => {
        try {
          await send(...args);
        } catch (error) {
          registerRetry(error);
          throw error;
        }
      },
    [registerRetry],
  );

  return {
    emailLogs: emailLogs || [],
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
