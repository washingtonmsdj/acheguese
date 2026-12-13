/**
 * usePush Hook
 *
 * React hook for the current user's push subscription and self-test flow.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PushService, type StoredPushSubscription } from '../services/PushService';
import { useToast } from '@/shared/hooks/use-toast';
import { retryCountdownRemaining } from '../utils/pushRetryAfter';
import {
  clearRetryDeadline,
  readRetryDeadline,
  writeRetryDeadline,
} from '../utils/retryDeadlineStorage';

const RETRY_CHANNEL = 'push';

interface SubscriptionTarget {
  id: string;
  endpoint: string;
}

function getBrowserNotificationPermission(): NotificationPermission | null {
  return typeof Notification === 'undefined' ? null : Notification.permission;
}

export function usePush(userId?: string) {
  const [isSupportResolved, setIsSupportResolved] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [currentBrowserEndpoint, setCurrentBrowserEndpoint] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  // Prazo absoluto da contagem regressiva (rate limit / horário silencioso):
  // a UI desabilita as ações e mostra o tempo real, sem martelar a Edge Function.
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
  // herda a espera da anterior (mesmo desenho do useEmail).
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
    (result: { retryAfterSeconds?: number }) => {
      if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
        const nowMs = Date.now();
        const deadlineMs = nowMs + result.retryAfterSeconds * 1000;
        setRetryNowMs(nowMs);
        setRetryDeadlineMs(deadlineMs);
        // Persiste: recarregar a página não zera a espera nem libera
        // tentativa antes da janela abrir.
        writeRetryDeadline(RETRY_CHANNEL, userId, deadlineMs, nowMs);
        return true;
      }
      return false;
    },
    [userId],
  );

  const refreshBrowserState = useCallback(async () => {
    try {
      const supported = PushService.isSupported();
      setIsSupported(supported);

      if (!supported) {
        setHasPermission(false);
        setPermission(null);
        setCurrentBrowserEndpoint(null);
        return;
      }

      const [granted, endpoint] = await Promise.all([
        PushService.hasPermission(),
        PushService.getCurrentBrowserSubscriptionEndpoint(),
      ]);
      setHasPermission(granted);
      setPermission(getBrowserNotificationPermission());
      setCurrentBrowserEndpoint(endpoint);
    } finally {
      setIsSupportResolved(true);
    }
  }, []);

  useEffect(() => {
    void refreshBrowserState();

    const handleFocus = () => {
      void refreshBrowserState();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshBrowserState();
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshBrowserState]);

  const {
    data: subscriptions,
    isLoading: isLoadingSubscriptions,
    error: subscriptionsError,
    refetch: refetchSubscriptions,
  } = useQuery<StoredPushSubscription[]>({
    queryKey: ['push-subscriptions', userId],
    queryFn: () => (userId ? PushService.getSubscriptions(userId) : Promise.resolve([])),
    enabled: !!userId && isSupportResolved && isSupported,
    staleTime: 1000 * 60 * 5,
  });

  const activeSubscriptions = useMemo(() => subscriptions ?? [], [subscriptions]);
  const currentSubscription = useMemo(
    () =>
      currentBrowserEndpoint
        ? activeSubscriptions.find((subscription) => subscription.endpoint === currentBrowserEndpoint) ?? null
        : null,
    [activeSubscriptions, currentBrowserEndpoint],
  );
  const isSubscribed = currentSubscription !== null;

  const subscribeMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('User ID is required');
      return PushService.subscribe(userId);
    },
    onSuccess: async (result) => {
      if (result.success) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['push-subscriptions', userId] }),
          refreshBrowserState(),
        ]);
        toast({
          title: 'Notificações ativadas',
          description: 'Este dispositivo foi registrado para receber notificações push.',
        });
      } else {
        await refreshBrowserState();
        const coolingDown = registerRetry(result);
        toast({
          title: 'Não foi possível ativar',
          description: coolingDown
            ? result.error
            : getBrowserNotificationPermission() === 'denied'
              ? 'As notificações estão bloqueadas nas permissões deste navegador.'
              : 'Tente novamente. Nenhum registro foi confirmado para este dispositivo.',
          variant: 'destructive',
        });
      }
    },
    onError: async () => {
      await refreshBrowserState();
      toast({
        title: 'Não foi possível ativar',
        description: 'Tente novamente. Nenhum registro foi confirmado para este dispositivo.',
        variant: 'destructive',
      });
    },
  });

  const unsubscribeMutation = useMutation({
    mutationFn: async ({ id, endpoint }: SubscriptionTarget) =>
      PushService.unsubscribe(id, endpoint),
    onSuccess: async (result, target) => {
      if (result.success) {
        await queryClient.invalidateQueries({ queryKey: ['push-subscriptions', userId] });
        if (target.endpoint === currentBrowserEndpoint) {
          await refreshBrowserState();
        }
        toast({
          title: 'Dispositivo removido',
          description:
            target.endpoint === currentBrowserEndpoint
              ? 'Este dispositivo não receberá mais notificações push.'
              : 'O dispositivo selecionado não receberá mais notificações push.',
        });
      } else {
        const coolingDown = registerRetry(result);
        toast({
          title: 'Não foi possível remover',
          description: coolingDown
            ? result.error
            : 'O dispositivo continua registrado. Tente novamente.',
          variant: 'destructive',
        });
      }
    },
    onError: () => {
      toast({
        title: 'Não foi possível remover',
        description: 'O dispositivo continua registrado. Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const sendTestMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('User ID is required');
      return PushService.sendTestNotification(userId);
    },
    onSuccess: (result) => {
      if (result.success) {
        toast({
          title: 'Notificação de teste enviada',
          description: 'Confira os dispositivos registrados para esta conta.',
        });
      } else {
        const coolingDown = registerRetry(result);
        toast({
          title: 'Não foi possível enviar o teste',
          description: coolingDown
            ? result.error
            : 'Confira a conexão e os dispositivos registrados e tente novamente.',
          variant: 'destructive',
        });
      }
    },
    onError: () => {
      toast({
        title: 'Não foi possível enviar o teste',
        description: 'Confira a conexão e os dispositivos registrados e tente novamente.',
        variant: 'destructive',
      });
    },
  });

  return {
    isSupportResolved,
    isSupported,
    hasPermission,
    permission,
    isSubscribed,
    currentBrowserEndpoint,
    currentSubscriptionId: currentSubscription?.id ?? null,
    subscriptions: activeSubscriptions,
    isLoadingSubscriptions,
    isSubscribing: subscribeMutation.isPending,
    isUnsubscribing: unsubscribeMutation.isPending,
    unsubscribingSubscriptionId: unsubscribeMutation.variables?.id ?? null,
    isSendingTest: sendTestMutation.isPending,
    retryCountdownSeconds,
    isRetryCoolingDown,
    subscriptionsError,
    subscribe: () => subscribeMutation.mutate(),
    unsubscribe: (subscriptionId: string, endpoint: string) =>
      unsubscribeMutation.mutate({ id: subscriptionId, endpoint }),
    sendTest: () => sendTestMutation.mutate(),
    refetchSubscriptions,
    refreshBrowserState,
    requestPermission: PushService.requestPermission,
  };
}
