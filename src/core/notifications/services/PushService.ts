/**
 * Push Service
 *
 * Handles browser push subscription lifecycle and self-test delivery.
 * Delivery authority stays in Supabase Edge Functions.
 */

import { logger } from '@/shared/utils/logger';
import { extractErrorMessage } from '@/shared/utils/friendlyError';
import {
  readSupabaseFunctionHttpErrorBody,
  resolveSupabaseFunctionErrorMessage,
  supabase,
} from '@/integrations/supabase';
import {
  parseRetryAfterSeconds,
  quietHoursRetryMessage,
  retryAfterMessage,
} from '../utils/pushRetryAfter';
import { isValidUUID } from '@/shared/utils/validation';
import { SessionService } from '@/core/session/services/SessionService';
import { decodeVapidPublicKey } from '../utils/vapidPublicKey';
import { isSessionOwner } from '../utils/sessionOwner';

export interface PushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  image?: string;
  data?: Record<string, unknown>;
  actions?: Array<{
    action: string;
    title: string;
    icon?: string;
  }>;
  tag?: string;
  requireInteraction?: boolean;
}

/**
 * Projeção da lista de dispositivos: só o que a UI usa. As chaves da
 * inscrição (p256dh/auth) nunca descem para o navegador — endpoint +
 * chaves é a capacidade de enviar push ao aparelho, inclusive aos
 * outros dispositivos da conta.
 */
export interface StoredPushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  device_name: string | null;
  is_active: boolean;
  created_at: string;
}

type OperationResult = {
  success: boolean;
  error?: string;
  /** Segundos até poder tentar de novo quando a Edge Function limita (429). */
  retryAfterSeconds?: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return extractErrorMessage(error);
}

async function edgeErrorMessage(error: unknown, fallback: string): Promise<string> {
  return (await resolveSupabaseFunctionErrorMessage(error)) ?? fallback;
}

/**
 * Erro de Edge Function sem descartar o retryAfter do rate limit:
 * o tempo volta no resultado e a mensagem diz quanto esperar.
 */
async function edgeErrorResult(
  error: unknown,
  fallback: string,
): Promise<OperationResult> {
  const payload = await readSupabaseFunctionHttpErrorBody(error);
  const retryAfterSeconds = parseRetryAfterSeconds(payload);
  if (retryAfterSeconds !== null) {
    const isQuietHours =
      isRecord(payload) && payload.code === 'quiet_hours';
    return {
      success: false,
      error: isQuietHours
        ? quietHoursRetryMessage(retryAfterSeconds)
        : retryAfterMessage(retryAfterSeconds),
      retryAfterSeconds,
    };
  }
  // Corpo já lido uma vez: reaproveitar, sem reler a Response.
  const payloadMessage =
    isRecord(payload) &&
    typeof (payload.error ?? payload.message) === 'string' &&
    String(payload.error ?? payload.message).trim()
      ? String(payload.error ?? payload.message).trim()
      : null;
  return {
    success: false,
    error: payloadMessage ?? (await edgeErrorMessage(error, fallback)),
  };
}

function isSuccessfulCommand(data: unknown): boolean {
  return isRecord(data) && data.success === true;
}

/**
 * Marcador local (só dica de dispositivo, nunca autoridade): quem registrou
 * o endpoint deste navegador. A verdade é a linha em push_subscriptions,
 * mas RLS esconde a linha do dono anterior — sem o marcador, a troca de
 * conta não saberia que o endpoint herdado precisa morrer.
 */
const PUSH_OWNER_STORAGE_KEY = 'acheguese:push-subscription-owner';

function readPushOwnerMarker(): string | null {
  try {
    return window.localStorage.getItem(PUSH_OWNER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writePushOwnerMarker(userId: string): void {
  try {
    window.localStorage.setItem(PUSH_OWNER_STORAGE_KEY, userId);
  } catch {
    // Sem storage, logout/subscribe ainda protegem o endpoint.
  }
}

function clearPushOwnerMarker(): void {
  try {
    window.localStorage.removeItem(PUSH_OWNER_STORAGE_KEY);
  } catch {
    // Idem.
  }
}

export class PushService {
  /** Check if push notifications are supported. */
  static isSupported(): boolean {
    if (import.meta.env.DEV) return false;
    return 'serviceWorker' in navigator && 'PushManager' in window;
  }

  /** Check if user has granted permission. */
  static async hasPermission(): Promise<boolean> {
    if (!this.isSupported()) return false;
    return Notification.permission === 'granted';
  }

  /** Return the endpoint owned by this browser, never an endpoint from another device. */
  static async getCurrentBrowserSubscriptionEndpoint(): Promise<string | null> {
    if (!this.isSupported()) return null;

    // Falha de leitura nao e "navegador nao registrado": null fica reservado
    // a ausencia legitima (sem registro/subscription); erro do service
    // worker sobe para o chamador preservar o estado conhecido (onda 304B).
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return null;
      const subscription = await registration.pushManager.getSubscription();
      return subscription?.endpoint ?? null;
    } catch (error) {
      logger.warn('Failed to resolve current browser push subscription:', {
        message: errorMessage(error),
      });
      throw error;
    }
  }

  private static hasBrowserPush(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      typeof window !== 'undefined' &&
      'PushManager' in window
    );
  }

  private static async currentBrowserSubscription(): Promise<globalThis.PushSubscription | null> {
    if (!this.hasBrowserPush()) return null;
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return null;
    return registration.pushManager.getSubscription();
  }

  /**
   * Troca de conta: se o endpoint deste navegador foi registrado por outra
   * conta, ele morre no navegador antes de qualquer uso da conta nova —
   * o dono anterior não recebe push neste dispositivo. A linha antiga no
   * servidor fica ativa-mas-morta (sem auth do dono não dá para desativar;
   * send-push recebe 410 e limpa). Retorna true se desanexou.
   */
  static async reconcileBrowserSubscriptionOwner(
    currentUserId: string,
  ): Promise<boolean> {
    const marker = readPushOwnerMarker();
    if (!marker || marker === currentUserId) return false;
    try {
      const browserSubscription = await this.currentBrowserSubscription();
      if (browserSubscription) await browserSubscription.unsubscribe();
      clearPushOwnerMarker();
      return true;
    } catch (error) {
      logger.warn('Failed to detach previous owner push subscription:', {
        message: errorMessage(error),
      });
      return false;
    }
  }

  /**
   * Logout / opt-out: desativa no servidor (com a auth ainda válida) e
   * mata o endpoint no navegador. O navegador morre mesmo se o servidor
   * falhar — sem endpoint não há entrega ao dono anterior — mas o
   * resultado só é sucesso se os dois lados confirmarem.
   */
  static async detachCurrentBrowserSubscription(): Promise<OperationResult> {
    let browserSubscription: globalThis.PushSubscription | null;
    try {
      browserSubscription = await this.currentBrowserSubscription();
    } catch (error) {
      return { success: false, error: errorMessage(error) };
    }
    if (!browserSubscription) {
      clearPushOwnerMarker();
      return { success: true };
    }

    let serverConfirmed = false;
    let serverError: string | undefined;
    const owner = await SessionService.getCurrentUser();
    if (!owner) {
      serverError = 'No authenticated owner to deactivate push subscription';
    } else {
      try {
        const rows = await this.getSubscriptions(owner.id);
        const row = rows.find(
          (candidate) => candidate.endpoint === browserSubscription.endpoint,
        );
        if (!row) {
          // Endpoint não é da conta atual: nada a desativar em seu nome.
          serverConfirmed = true;
        } else {
          const { data, error } = await supabase.functions.invoke(
            'unsubscribe-push',
            { body: { subscriptionId: row.id } },
          );
          if (error) {
            const result = await edgeErrorResult(
              error,
              'Failed to remove push subscription',
            );
            serverError = result.error;
          } else if (!isSuccessfulCommand(data)) {
            serverError = 'Invalid push unsubscribe response';
          } else {
            serverConfirmed = true;
          }
        }
      } catch (error) {
        serverError = errorMessage(error);
      }
    }

    let browserConfirmed = false;
    try {
      browserConfirmed = await browserSubscription.unsubscribe();
    } catch (error) {
      logger.warn('Failed to unsubscribe browser push subscription:', {
        message: errorMessage(error),
      });
    }
    if (browserConfirmed) clearPushOwnerMarker();

    if (serverConfirmed && browserConfirmed) return { success: true };
    return {
      success: false,
      error:
        serverError ??
        'Browser push subscription could not be fully detached',
    };
  }

  /** Request permission for push notifications. */
  static async requestPermission(): Promise<boolean> {
    if (!this.isSupported()) {
      throw new Error('Push notifications are not supported in this browser');
    }

    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  /** Subscribe the current user/device to push notifications. */
  static async subscribe(userId: string): Promise<OperationResult> {
    try {
      if (!(await isSessionOwner(userId))) {
        return { success: false, error: 'Push subscription owner mismatch' };
      }

      if (!this.isSupported()) {
        return { success: false, error: 'Push notifications not supported' };
      }

      // Só com opt-in explícito (chamada da UI) e para o dono atual da
      // sessão: userId herdado de uma conta anterior nunca registra
      // endpoint em nome dela.
      const owner = await SessionService.getCurrentUser();
      if (!owner || owner.id !== userId) {
        return {
          success: false,
          error: 'Push subscription requires the current account owner',
        };
      }

      const hasPermission = await this.requestPermission();
      if (!hasPermission) {
        return { success: false, error: 'Permission denied' };
      }

      const registration = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      // Endpoint herdado de outra conta (troca sem logout, ou logout que
      // não conseguiu desanexar): morre antes de assinar, senão o insert
      // colide no UNIQUE(endpoint) e o dono anterior segue recebendo.
      // Se a posse não puder ser confirmada, falha sem tocar em nada.
      let ownedExistingEndpoint: string | null = null;
      const existing = await registration.pushManager.getSubscription();
      if (existing) {
        const rows = await this.getSubscriptions(userId);
        if (rows.some((row) => row.endpoint === existing.endpoint)) {
          ownedExistingEndpoint = existing.endpoint;
        } else {
          const detached = await existing.unsubscribe();
          if (!detached) {
            return {
              success: false,
              error: 'Previous account push subscription could not be detached',
            };
          }
          clearPushOwnerMarker();
        }
      }

      const { data: configData, error: configError } = await supabase.functions.invoke(
        'get-push-config',
      );

      if (configError) {
        const result = await edgeErrorResult(
          configError,
          'Failed to get push configuration',
        );
        logger.error('Error getting push config:', { message: result.error });
        return result;
      }

      // Chave fora do contrato Web Push (demo/placeholder, truncada,
      // outro formato) é configuração inválida do servidor: falha
      // fechada aqui, sem entregar valor cru ao pushManager e sem
      // sucesso falso. O juiz é decodeVapidPublicKey (SSOT do cliente).
      const applicationServerKey = isRecord(configData)
        ? decodeVapidPublicKey(configData.vapidPublicKey)
        : null;
      if (!applicationServerKey) {
        return { success: false, error: 'Invalid push configuration response' };
      }

      const browserSubscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as unknown as BufferSource,
      });

      const rollbackBrowserSubscription = async () => {
        // Endpoint que já era do dono atual é registro válido: falha do
        // servidor não pode destruí-lo. Só endpoint novo volta atrás.
        if (browserSubscription.endpoint === ownedExistingEndpoint) return;
        try {
          await browserSubscription.unsubscribe();
        } catch (rollbackError) {
          logger.warn('Failed to roll back browser push subscription:', {
            message: errorMessage(rollbackError),
          });
        }
      };

      const subscriptionJson = browserSubscription.toJSON();
      const endpoint = subscriptionJson.endpoint;
      const p256dh = subscriptionJson.keys?.p256dh;
      const auth = subscriptionJson.keys?.auth;
      if (!endpoint || !p256dh || !auth) {
        await rollbackBrowserSubscription();
        return { success: false, error: 'Invalid browser push subscription' };
      }

      const { data, error } = await supabase.functions.invoke('subscribe-push', {
        body: {
          userId,
          subscription: { endpoint, p256dh, auth },
          userAgent: navigator.userAgent,
          deviceName: this.getDeviceName(),
        },
      });

      if (error) {
        await rollbackBrowserSubscription();
        const result = await edgeErrorResult(error, 'Failed to store push subscription');
        logger.error('Error storing push subscription:', { message: result.error });
        return result;
      }

      if (
        !isRecord(data) ||
        data.success !== true ||
        typeof data.subscriptionId !== 'string' ||
        !isValidUUID(data.subscriptionId)
      ) {
        await rollbackBrowserSubscription();
        return { success: false, error: 'Invalid push subscription response' };
      }

      writePushOwnerMarker(userId);
      return { success: true };
    } catch (error) {
      const message = errorMessage(error);
      logger.error('Exception subscribing to push:', { message });
      return { success: false, error: message };
    }
  }

  /**
   * Disable one server-side subscription. Browser cleanup is performed only
   * when the disabled record belongs to this exact browser endpoint; removing
   * another device must never silently unsubscribe the current device.
   */
  static async unsubscribe(
    userId: string,
    subscriptionId: string,
    subscriptionEndpoint: string,
  ): Promise<OperationResult> {
    try {
      // Amarra de dono: alvo capturado antes da troca de conta na mesma aba
      // não dispara remoção com o token da conta atual nem limpa a inscrição
      // do navegador em nome da anterior.
      const sessionUser = await SessionService.getCurrentUser();
      if (
        !sessionUser ||
        sessionUser.id.toLowerCase() !== userId.trim().toLowerCase()
      ) {
        return { success: false, error: 'Push unsubscribe owner mismatch' };
      }

      const { data, error } = await supabase.functions.invoke('unsubscribe-push', {
        body: { subscriptionId },
      });

      if (error) {
        const result = await edgeErrorResult(error, 'Failed to remove push subscription');
        logger.error('Error removing push subscription:', { message: result.error });
        return result;
      }

      if (!isSuccessfulCommand(data)) {
        return { success: false, error: 'Invalid push unsubscribe response' };
      }

      if (this.isSupported()) {
        try {
          const registration = await navigator.serviceWorker.getRegistration();
          const browserSubscription = await registration?.pushManager.getSubscription();
          if (
            browserSubscription &&
            browserSubscription.endpoint === subscriptionEndpoint
          ) {
            await browserSubscription.unsubscribe();
            clearPushOwnerMarker();
          }
        } catch (browserError) {
          logger.warn('Server disabled push but browser cleanup failed:', {
            message: errorMessage(browserError),
          });
        }
      }

      return { success: true };
    } catch (error) {
      const message = errorMessage(error);
      logger.error('Exception unsubscribing from push:', { message });
      return { success: false, error: message };
    }
  }

  /** Get active push subscriptions for the current user. */
  static async getSubscriptions(userId: string): Promise<StoredPushSubscription[]> {
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, device_name, is_active, created_at')
      .eq('user_id', userId)
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching push subscriptions:', error);
      throw error;
    }

    // Payload nulo nao e "nenhum dispositivo": select legitimo devolve
    // []; null sem erro e resposta invalida e sobe como erro (onda 292B).
    if (!data) {
      const invalid = new Error("Resposta inválida ao carregar dispositivos push");
      logger.error('Error fetching push subscriptions:', invalid);
      throw invalid;
    }
    // Amarra de dono (onda 312B): dispositivo de outra conta, inativo ou
    // sem endpoint/id válido não é listado (nem removível) nesta conta.
    if (
      !data.every(
        (row) =>
          typeof row.user_id === 'string' &&
          row.user_id.toLowerCase() === userId.toLowerCase() &&
          row.is_active === true &&
          typeof row.endpoint === 'string' &&
          row.endpoint.trim() !== '' &&
          isValidUUID(row.id),
      )
    ) {
      logger.error('Push subscription list owner binding mismatch');
      throw new Error('Resposta inválida ao carregar dispositivos push.');
    }
    // Projeção explícita na fronteira: mesmo que a resposta traga colunas
    // a mais, só os campos da lista chegam ao estado/cache do cliente.
    return data.map((row) => ({
      id: row.id,
      user_id: row.user_id,
      endpoint: row.endpoint,
      device_name: row.device_name,
      is_active: row.is_active,
      created_at: row.created_at,
    }));
  }

  /**
   * Self-delivery primitive used only by the test notification flow.
   * The Edge function rejects attempts to send to another user.
   */
  private static async sendToUser(
    userId: string,
    notification: PushNotificationPayload,
  ): Promise<OperationResult> {
    try {
      if (!(await isSessionOwner(userId))) {
        return { success: false, error: 'Push delivery owner mismatch' };
      }

      const { data, error } = await supabase.functions.invoke('send-push', {
        body: { userId, notification },
      });

      if (error) {
        const result = await edgeErrorResult(error, 'Failed to send push notification');
        logger.error('Error sending push notification:', { message: result.error });
        return result;
      }

      if (!isRecord(data) || data.success !== true) {
        return { success: false, error: 'Invalid push delivery response' };
      }

      const successCount = data.successCount;
      if (typeof successCount !== 'number' || !Number.isSafeInteger(successCount) || successCount < 1) {
        const errors = Array.isArray(data.errors)
          ? data.errors.filter((entry): entry is string => typeof entry === 'string')
          : [];
        return {
          success: false,
          error: errors[0] ?? 'Push provider did not deliver the notification',
        };
      }

      return { success: true };
    } catch (error) {
      const message = errorMessage(error);
      logger.error('Exception sending push notification:', { message });
      return { success: false, error: message };
    }
  }

  /** Test push notification for the current user. */
  static async sendTestNotification(userId: string): Promise<OperationResult> {
    return this.sendToUser(userId, {
      title: 'Notificação de Teste',
      body: 'Se você está vendo isso, as notificações push estão funcionando!',
      icon: '/icon-192x192.png',
      badge: '/badge-72x72.png',
      tag: 'test-notification',
      data: {
        type: 'test',
        timestamp: Date.now(),
      },
    });
  }

  private static getDeviceName(): string {
    const ua = navigator.userAgent;

    if (/iPhone/.test(ua)) return 'iPhone';
    if (/iPad/.test(ua)) return 'iPad';
    if (/Android/.test(ua)) {
      const match = ua.match(/Android.*?;\s*([^)]+)/);
      return match ? match[1] : 'Android Device';
    }

    if (/Chrome/.test(ua)) return 'Chrome';
    if (/Firefox/.test(ua)) return 'Firefox';
    if (/Safari/.test(ua)) return 'Safari';
    if (/Edge/.test(ua)) return 'Edge';

    return 'Unknown Device';
  }
}
