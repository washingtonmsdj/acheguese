/**
 * usePush Hook
 *
 * React hook for the current user's push subscription and self-test flow.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  // Dono que disparou: o React Query troca as opções da mutation pendente
  // a cada render, então o userId do closure pode já ser o da conta nova.
  userId?: string;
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
  const [browserStateError, setBrowserStateError] = useState<string | null>(null);
  // So o refresh mais recente publica o estado do navegador: foco/
  // visibilidade disparam refreshes concorrentes e um obsoleto resolvendo
  // por ultimo restaurava endpoint/permissao anteriores (onda 304B).
  const browserStateSeqRef = useRef(0);
  const queryClient = useQueryClient();
  const activeUserIdRef = useRef(userId);
  activeUserIdRef.current = userId;
  const { toast } = useToast();
  // Prazo absoluto da contagem regressiva (rate limit / horário silencioso):
  // a UI desabilita as ações e mostra o tempo real, sem martelar a Edge Function.
  // O prazo carrega o dono: sem isso, o primeiro render após a troca de
  // conta exibia a contagem da anterior na tela da nova (ações
  // desabilitadas por espera alheia) e a expiração podia limpar o prazo
  // salvo da conta vigente. Mesmo desenho do useEmail.
  const [retryDeadline, setRetryDeadline] = useState<{
    ownerProfileId: string | undefined;
    deadlineMs: number | null;
  }>(() => ({
    ownerProfileId: userId,
    deadlineMs: readRetryDeadline(RETRY_CHANNEL, userId),
  }));
  const retryDeadlineMs =
    retryDeadline.ownerProfileId === userId ? retryDeadline.deadlineMs : null;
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

  const registerRetry = useCallback(
    (result: { retryAfterSeconds?: number }, ownerProfileId?: string) => {
      if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
        const nowMs = Date.now();
        const deadlineMs = nowMs + result.retryAfterSeconds * 1000;
        // O prazo é do dono que disparou; a tela só trava se ele ainda
        // for a conta ativa (troca de conta em voo não herda a espera).
        if (activeUserIdRef.current === ownerProfileId) {
          setRetryNowMs(nowMs);
          setRetryDeadline({ ownerProfileId: ownerProfileId, deadlineMs });
        }
        // Persiste: recarregar a página não zera a espera nem libera
        // tentativa antes da janela abrir.
        writeRetryDeadline(RETRY_CHANNEL, ownerProfileId, deadlineMs, nowMs);
        return true;
      }
      return false;
    },
    [],
  );

  const refreshBrowserState = useCallback(async () => {
    const seq = ++browserStateSeqRef.current;
    const isCurrent = () => browserStateSeqRef.current === seq;
    try {
      const supported = PushService.isSupported();
      setIsSupported(supported);

      if (!supported) {
        setHasPermission(false);
        setPermission(null);
        setCurrentBrowserEndpoint(null);
        setBrowserStateError(null);
        return;
      }

      const [granted, endpoint] = await Promise.all([
        PushService.hasPermission(),
        PushService.getCurrentBrowserSubscriptionEndpoint(),
      ]);
      if (!isCurrent()) return;
      setHasPermission(granted);
      setPermission(getBrowserNotificationPermission());
      setCurrentBrowserEndpoint(endpoint);
      setBrowserStateError(null);
    } catch {
      // Erro de leitura nao e "nao registrado": preserva permissao/endpoint
      // conhecidos e expoe o erro para a tela oferecer nova tentativa.
      if (isCurrent()) {
        setBrowserStateError(
          'Não foi possível verificar o registro push deste navegador.',
        );
      }
    } finally {
      if (isCurrent()) setIsSupportResolved(true);
    }
  }, []);

  // Troca de conta: endpoint registrado pela conta anterior morre no
  // navegador; a conta nova só recebe se fizer opt-in próprio.
  useEffect(() => {
    if (!userId) return;
    void PushService.reconcileBrowserSubscriptionOwner(userId).then(
      (detached) => {
        if (detached) void refreshBrowserState();
      },
    );
  }, [userId, refreshBrowserState]);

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
    mutationFn: async ({ userId: ownerProfileId }: { userId: string }) =>
      PushService.subscribe(ownerProfileId),
    onSuccess: async (result, { userId: ownerProfileId }) => {
      const isActiveOwner = activeUserIdRef.current === ownerProfileId;
      if (result.success) {
        await queryClient.invalidateQueries({
          queryKey: ['push-subscriptions', ownerProfileId],
        });
        if (!isActiveOwner) return;
        await refreshBrowserState();
        toast({
          title: 'Notificações ativadas',
          description: 'Este dispositivo foi registrado para receber notificações push.',
        });
      } else {
        const coolingDown = registerRetry(result, ownerProfileId);
        if (!isActiveOwner) return;
        await refreshBrowserState();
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
    onError: async (_error, { userId: ownerProfileId }) => {
      if (activeUserIdRef.current !== ownerProfileId) return;
      await refreshBrowserState();
      toast({
        title: 'Não foi possível ativar',
        description: 'Tente novamente. Nenhum registro foi confirmado para este dispositivo.',
        variant: 'destructive',
      });
    },
  });

  const unsubscribeMutation = useMutation({
    mutationFn: async ({ id, endpoint }: SubscriptionTarget) => {
      if (!userId) throw new Error('User ID is required');
      return PushService.unsubscribe(userId, id, endpoint);
    },
    onSuccess: async (result, target) => {
      const isActiveOwner = activeUserIdRef.current === target.userId;
      if (result.success) {
        await queryClient.invalidateQueries({
          queryKey: ['push-subscriptions', target.userId],
        });
        if (!isActiveOwner) return;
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
        const coolingDown = registerRetry(result, target.userId);
        if (!isActiveOwner) return;
        toast({
          title: 'Não foi possível remover',
          description: coolingDown
            ? result.error
            : 'O dispositivo continua registrado. Tente novamente.',
          variant: 'destructive',
        });
      }
    },
    onError: (_error, target) => {
      if (activeUserIdRef.current !== target.userId) return;
      toast({
        title: 'Não foi possível remover',
        description: 'O dispositivo continua registrado. Tente novamente.',
        variant: 'destructive',
      });
    },
  });

  const sendTestMutation = useMutation({
    mutationFn: async ({ userId: ownerProfileId }: { userId: string }) =>
      PushService.sendTestNotification(ownerProfileId),
    onSuccess: (result, { userId: ownerProfileId }) => {
      const isActiveOwner = activeUserIdRef.current === ownerProfileId;
      if (result.success) {
        if (!isActiveOwner) return;
        toast({
          title: 'Notificação de teste enviada',
          description: 'Confira os dispositivos registrados para esta conta.',
        });
      } else {
        const coolingDown = registerRetry(result, ownerProfileId);
        if (!isActiveOwner) return;
        toast({
          title: 'Não foi possível enviar o teste',
          description: coolingDown
            ? result.error
            : 'Confira a conexão e os dispositivos registrados e tente novamente.',
          variant: 'destructive',
        });
      }
    },
    onError: (_error, { userId: ownerProfileId }) => {
      if (activeUserIdRef.current !== ownerProfileId) return;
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
    browserStateError,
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
    subscribe: () => {
      if (userId) subscribeMutation.mutate({ userId });
    },
    unsubscribe: (subscriptionId: string, endpoint: string) =>
      unsubscribeMutation.mutate({ id: subscriptionId, endpoint, userId }),
    sendTest: () => {
      if (userId) sendTestMutation.mutate({ userId });
    },
    refetchSubscriptions,
    refreshBrowserState,
    requestPermission: PushService.requestPermission,
  };
}
