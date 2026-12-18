/**
 * TrackingService - SSOT para rastreio de posição e presença
 *
 * Responsabilidades:
 * - Gerenciar subscriptions de tracking
 * - Coordenar providers de tracking
 * - Manter histórico mínimo
 * - Controlar frequência de atualização
 *
 * Regras:
 * - ZERO acessos diretos ao supabase fora dos providers
 * - Todas as subscriptions passam por aqui
 * - Gerenciamento centralizado de estado
 *
 * Padrão: Banco → Service → Hook → Component
 */
import { logger } from '@/shared/utils/logger';
import { supabase as defaultSupabase } from '@/integrations/supabase';
import {
  RealtimeService,
  realtimeService,
  type RealtimeTopic,
} from '@/core/realtime';
import { trackError } from '@/shared/utils/errorTracking';
import { TIMEOUTS } from '@/shared/constants';
import type { SupabaseClient } from '@/integrations/supabase';
import type {
  TrackingPosition,
  TrackingSnapshot,
  TrackingHistoryEntry,
  PresenceStatus,
  HeartbeatPayload,
  TrackingSubscription,
  TrackingSubscriptionConfig,
  TrackingProvider,
  TrackingServiceConfig,
  TrackingFilter,
} from '../types';
import { ReconnectionManager, type ConnectionState } from './ReconnectionManager';

interface TrackingRow {
  id?: string;
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  altitude?: number | null;
  updated_at?: string | null;
  timestamp?: string | null;
  created_at?: string | null;
  source?: string | null;
  driver_profile_id?: string | null;
  user_id?: string | null;
  vehicle_id?: string | null;
}

interface ActiveTrackingSubscription extends TrackingSubscription {
  callback: (position: TrackingPosition) => void;
}

/** Tempo máximo aguardando evidência SUBSCRIBED numa reconexão manual. */
const FORCE_RECONNECT_TIMEOUT_MS = 10_000;

export class TrackingService {
  private static instance: TrackingService;
  private subscriptions = new Map<string, ActiveTrackingSubscription>();
  private config: TrackingServiceConfig;
  private heartbeatTimers = new Map<string, NodeJS.Timeout>();
  private supabaseClient: SupabaseClient;
  private realtimeClient: RealtimeService;
  private reconnectionManager: ReconnectionManager;

  constructor(supabaseClient?: SupabaseClient) {
    this.supabaseClient = supabaseClient || defaultSupabase;
    this.realtimeClient = supabaseClient
      ? new RealtimeService(supabaseClient)
      : realtimeService;
    this.config = {
      defaultUpdateInterval: TIMEOUTS.GPS_LOCATION,
      enableHistory: true,
      historyLimit: 100,
      heartbeatInterval: TIMEOUTS.DEFAULT_REQUEST,
    };
    
    // Estado de conexão derivado de evidência de canal (fail-closed):
    // nasce disconnected e só vira connected com canal SUBSCRIBED.
    this.reconnectionManager = new ReconnectionManager();
    this.reconnectionManager.start();
    
    // Monitorar mudanças de estado de conexão
    this.reconnectionManager.onConnectionStateChange((state) => {
      this.handleConnectionStateChange(state);
    });
  }

  static getInstance(supabaseClient?: SupabaseClient): TrackingService {
    if (!TrackingService.instance) {
      TrackingService.instance = new TrackingService(supabaseClient);
    }
    return TrackingService.instance;
  }

  /**
   * Configura o serviço
   */
  configure(config: Partial<TrackingServiceConfig>): void {
    this.config = { ...this.config, ...config };
  }

  // ============================================
  // POSITION OPERATIONS
  // ============================================

  /**
   * Obtém posição atual de uma entidade
   * 
   * GATE 2: Mapeamento explícito BANCO → APP
   * - lat → latitude
   * - lng → longitude
   */
  async getCurrentPosition(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver'
  ): Promise<TrackingPosition | null> {
    try {
      const tableName = this.getTableName(entityType);
      const idField = this.getIdField(entityType);

      const { data, error } = await this.supabaseClient
        .from(tableName)
        .select('*')
        .eq(idField, entityId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      // GATE 2: Conversão explícita BANCO → APP
      return this.mapToPosition(data as TrackingRow);
    } catch (error) {
      logger.error('[TrackingService] Error getting current position:', error);
      return null;
    }
  }

  /**
   * Atualiza posição de uma entidade
   * 
   * GATE 2: Mapeamento explícito APP → BANCO
   * - latitude → lat
   * - longitude → lng
   * 
   * GATE 4: Retry automático em caso de falha
   * GATE 5: Atualiza last_seen_at para motoristas
   */
  async updatePosition(
    entityId: string,
    position: Omit<TrackingPosition, 'timestamp'>,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver',
    metadata?: Record<string, unknown>
  ): Promise<void> {
    try {
      if (entityType === 'driver') {
        const { MobilityRpcService } = await import(
          '@/core/mobility/services/MobilityRpcService'
        );
        const result = await MobilityRpcService.updateDriverLocation(
          {
            driverProfileId: entityId,
            lat: position.latitude,
            lng: position.longitude,
            accuracy: position.accuracy ?? undefined,
            heading: position.heading ?? undefined,
            speed: position.speed ?? undefined,
            altitude: position.altitude ?? undefined,
          },
          this.supabaseClient,
        );

        if (result.success !== true) {
          throw new Error(
            result.error || result.reason || 'Driver location update was rejected',
          );
        }
        return;
      }

      const tableName = this.getTableName(entityType);
      const idField = this.getIdField(entityType);

      // Non-driver tracking still uses the existing entity-specific storage.
      const updateData = {
        [idField]: entityId,
        lat: position.latitude,
        lng: position.longitude,
        accuracy: position.accuracy,
        heading: position.heading,
        speed: position.speed,
        altitude: position.altitude,
        updated_at: new Date().toISOString(),
        ...metadata,
      };

      const { error } = await this.supabaseClient
        .from(tableName)
        .upsert(updateData, { onConflict: idField });

      if (error) throw error;
    } catch (error) {
      logger.error('[TrackingService] Error updating position:', error);
      
      // GATE 4: Adicionar operação pendente para retry
      this.reconnectionManager.addPendingOperation({
        id: `position-${entityId}-${Date.now()}`,
        type: 'position_update',
        payload: { entityId, position, entityType, metadata },
        timestamp: new Date().toISOString(),
      });
      
      throw error;
    }
  }

  /**
   * Subscreve a atualizações de posição em tempo real
   * 
   * GATE 2: Payload do realtime convertido BANCO → APP
   * - lat → latitude
   * - lng → longitude
   * 
   * GATE 4: Reconexão automática registrada
   */
  subscribeToPosition(
    entityId: string,
    callback: (position: TrackingPosition) => void,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver',
    config?: Partial<TrackingSubscriptionConfig>
  ): TrackingSubscription {
    const subscriptionId = `${entityType}-position-${entityId}`;
    // Remove subscription existente se houver
    this.unsubscribe(subscriptionId);

    // Registra o canal antes de assinar: sem evidência SUBSCRIBED do
    // transporte, o estado de conexão não pode afirmar connected.
    this.reconnectionManager.start();
    this.reconnectionManager.registerChannel(subscriptionId);
    try {
      const realtimeSubscription = this.realtimeClient.subscribe(
        this.getRealtimeTopic(entityType),
        {
          filterValues: { entityId },
          onEvent: ({ eventType, row }) => {
            if (eventType === 'DELETE') return;
            const position = this.mapToPosition(row as unknown as TrackingRow);
            callback(position);
          },
          onStatusChange: (status) => {
            this.reconnectionManager.reportChannelStatus(subscriptionId, status);
          },
        },
      );

      const subscription: ActiveTrackingSubscription = {
        id: subscriptionId,
        config: {
          entityId,
          entityType,
          ...config,
        },
        callback,
        unsubscribe: () => {
          realtimeSubscription.unsubscribe();
          this.subscriptions.delete(subscriptionId);
          this.reconnectionManager.unregisterChannel(subscriptionId);
        },
        isActive: true,
      };

      this.subscriptions.set(subscriptionId, subscription);
      return subscription;
    } catch (error) {
      this.reconnectionManager.unregisterChannel(subscriptionId);
      trackError(error as Error, {
        component: 'TrackingService',
        action: 'subscribeToPosition',
        metadata: { entityId, entityType },
      });
      throw error;
    }
  }

  // ============================================
  // PRESENCE OPERATIONS
  // ============================================

  /**
   * Obtém status de presença
   */
  async getPresence(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver'
  ): Promise<PresenceStatus> {
    try {
      if (entityType === 'driver') {
        const { data, error } = await this.supabaseClient
          .from('driver_availability')
          .select('is_online, is_available, active_ride_id')
          .eq('profile_id', entityId)
          .maybeSingle();

        if (error) throw error;
        if (!data) return 'unknown';
        if (!data.is_online) return 'offline';
        if (data.active_ride_id) return 'busy';
        if (data.is_available) return 'online';
        return 'away';
      }

      return 'unknown';
    } catch (error) {
      logger.error('[TrackingService] Error getting presence:', error);
      return 'unknown';
    }
  }

  /**
   * Atualiza status de presença
   */
  async updatePresence(
    entityId: string,
    status: PresenceStatus,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver'
  ): Promise<void> {
    try {
      if (entityType === 'driver') {
        if (status === 'unknown') {
          return;
        }

        const { MobilityRpcService } = await import(
          '@/core/mobility/services/MobilityRpcService'
        );
        const availabilityAction =
          status === 'offline'
            ? 'go_offline'
            : status === 'away'
              ? 'pause_available'
              : 'heartbeat';

        const result = await MobilityRpcService.updateDriverAvailability(
          {
            driverProfileId: entityId,
            availabilityAction,
          },
          this.supabaseClient,
        );

        if (result.success !== true) {
          throw new Error(
            result.error || result.reason || 'Driver presence update was rejected',
          );
        }
      }
    } catch (error) {
      logger.error('[TrackingService] Error updating presence:', error);
      throw error;
    }
  }

  // ============================================
  // HEARTBEAT
  // ============================================

  /**
   * Envia heartbeat
   * 
   * GATE 5: Atualiza last_seen_at para motoristas
   */
  async sendHeartbeat(payload: HeartbeatPayload): Promise<void> {
    try {
      // Atualiza posição se fornecida
      if (payload.position) {
        await this.updatePosition(
          payload.entityId,
          payload.position,
          payload.entityType
        );
      }

      // Atualiza status se fornecido
      if (payload.status) {
        await this.updatePresence(payload.entityId, payload.status, payload.entityType);
      }

      // Driver position/presence commands already refresh last_seen_at.
      // A heartbeat with neither payload still refreshes the canonical presence row.
      if (
        payload.entityType === 'driver'
        && !payload.position
        && !payload.status
      ) {
        const { MobilityRpcService } = await import(
          '@/core/mobility/services/MobilityRpcService'
        );
        const result = await MobilityRpcService.updateDriverAvailability(
          {
            driverProfileId: payload.entityId,
            availabilityAction: 'heartbeat',
          },
          this.supabaseClient,
        );
        if (result.success !== true) {
          throw new Error(
            result.error || result.reason || 'Driver heartbeat was rejected',
          );
        }
      }

      logger.debug('[TrackingService] Heartbeat sent:', payload.entityId);
    } catch (error) {
      logger.error('[TrackingService] Error sending heartbeat:', error);
      throw error;
    }
  }

  /**
   * Inicia heartbeat automático
   */
  startHeartbeat(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device',
    getPosition: () => TrackingPosition | null,
    getStatus?: () => PresenceStatus
  ): void {
    const timerId = `${entityType}-heartbeat-${entityId}`;

    // Para timer existente se houver
    this.stopHeartbeat(entityId, entityType);

    const timer = setInterval(async () => {
      const position = getPosition();
      const status = getStatus?.();

      await this.sendHeartbeat({
        entityId,
        entityType,
        timestamp: new Date().toISOString(),
        position: position || undefined,
        status,
      });
    }, this.config.heartbeatInterval);

    this.heartbeatTimers.set(timerId, timer);
  }

  /**
   * Para heartbeat automático
   */
  stopHeartbeat(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device'
  ): void {
    const timerId = `${entityType}-heartbeat-${entityId}`;
    const timer = this.heartbeatTimers.get(timerId);
    if (timer) {
      clearInterval(timer);
      this.heartbeatTimers.delete(timerId);
    }
  }

  // ============================================
  // HISTORY
  // ============================================

  /**
   * Obtém histórico de tracking
   */
  async getHistory(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver',
    limit: number = 100
  ): Promise<TrackingHistoryEntry[]> {
    try {
      const tableName = this.getTableName(entityType);
      const idField = this.getIdField(entityType);

      const { data, error } = await this.supabaseClient
        .from(tableName)
        .select('*')
        .eq(idField, entityId)
        .order('updated_at', { ascending: false })
        .limit(limit);

      if (error) throw error;

      return ((data ?? []) as TrackingRow[]).map((row) => this.mapToHistoryEntry(row));
    } catch (error) {
      logger.error('[TrackingService] Error getting tracking history:', error);
      return [];
    }
  }

  // ============================================
  // SUBSCRIPTION MANAGEMENT
  // ============================================

  /**
   * Cancela subscription específica
   */
  unsubscribe(subscriptionId: string): void {
    const subscription = this.subscriptions.get(subscriptionId);
    if (subscription) {
      subscription.unsubscribe();
      this.subscriptions.delete(subscriptionId);
    }
  }

  /**
   * Cancela todas as subscriptions
   */
  unsubscribeAll(): void {
    this.subscriptions.forEach((sub) => sub.unsubscribe());
    this.subscriptions.clear();
    this.heartbeatTimers.forEach((timer) => clearInterval(timer));
    this.heartbeatTimers.clear();
    
    // GATE 4: Parar gerenciador de reconexão
    this.reconnectionManager.stop();
  }

  /**
   * Lista subscriptions ativas
   */
  getActiveSubscriptions(): TrackingSubscription[] {
    return Array.from(this.subscriptions.values()).filter((s) => s.isActive);
  }

  // ============================================
  // GATE 4: RECONNECTION & RECOVERY
  // ============================================

  /**
   * Obtém estado da conexão
   */
  getConnectionState(): ConnectionState {
    return this.reconnectionManager.getConnectionState();
  }

  /**
   * Força reconexão manual recriando as subscriptions ativas com o callback
   * original. Resolve `true` somente quando todos os canais recriados
   * comprovarem SUBSCRIBED; sem subscription ativa, com falha ao recriar
   * alguma ou no timeout, resolve `false` — nunca sucesso presumido.
   */
  async forceReconnect(): Promise<boolean> {
    logger.info('[TrackingService] Forcing manual reconnection');
    this.reconnectionManager.start();

    const activeSubscriptions = Array.from(this.subscriptions.values())
      .filter((sub) => sub.isActive);
    if (activeSubscriptions.length === 0) {
      logger.warn('[TrackingService] Manual reconnection without active subscriptions');
      return false;
    }

    let recreatedAll = true;
    for (const sub of activeSubscriptions) {
      const { entityId, entityType, ...config } = sub.config;
      this.unsubscribe(sub.id);
      try {
        this.subscribeToPosition(entityId, sub.callback, entityType, config);
      } catch (error) {
        recreatedAll = false;
        logger.error('[TrackingService] Failed to recreate subscription', {
          id: sub.id,
          entityId,
          entityType,
          error,
        });
      }
    }
    if (!recreatedAll) return false;

    return this.reconnectionManager.waitForConnected(FORCE_RECONNECT_TIMEOUT_MS);
  }

  /**
   * Sincroniza estado após reconexão
   * 
   * GATE 5: Atualiza last_seen_at para motoristas
   */
  async syncStateAfterReconnection(
    entityId: string,
    entityType: 'driver' | 'user' | 'vehicle' | 'device' = 'driver'
  ): Promise<TrackingPosition | null> {
    logger.info('[TrackingService] Syncing state after reconnection', {
      entityId,
      entityType,
    });

    try {
      // Buscar posição mais recente do banco
      const position = await this.getCurrentPosition(entityId, entityType);
      
      if (!position) {
        logger.warn('[TrackingService] No position found after reconnection', {
          entityId,
        });
        return null;
      }

      // Verificar se posição está stale
      const positionAge = Date.now() - new Date(position.timestamp).getTime();
      const isStale = positionAge > 60000; // 1 minuto

      if (isStale) {
        logger.warn('[TrackingService] Position is stale after reconnection', {
          entityId,
          age: positionAge,
        });
      }

      if (entityType === 'driver') {
        const { MobilityRpcService } = await import(
          '@/core/mobility/services/MobilityRpcService'
        );
        const result = await MobilityRpcService.updateDriverAvailability(
          {
            driverProfileId: entityId,
            availabilityAction: 'heartbeat',
          },
          this.supabaseClient,
        );
        if (result.success !== true) {
          logger.warn('[TrackingService] Reconnection heartbeat was rejected', {
            entityId,
            reason: result.error || result.reason,
          });
        }
      }

      return position;
    } catch (error) {
      logger.error('[TrackingService] Error syncing state', { error });
      return null;
    }
  }

  /**
   * Trata mudança de estado de conexão
   */
  private handleConnectionStateChange(state: ConnectionState): void {
    logger.info('[TrackingService] Connection state changed', { state });

    if (state.status === 'connected') {
      // Conexão comprovada por evidência de canal: reprocessar pendentes.
      void this.retryPendingOperations();
    }
  }

  /**
   * Reprocessa operações pendentes
   */
  private async retryPendingOperations(): Promise<void> {
    const pending = this.reconnectionManager.getPendingOperations();
    
    if (pending.length === 0) {
      return;
    }

    logger.info('[TrackingService] Retrying pending operations', {
      count: pending.length,
    });

    for (const operation of pending) {
      try {
        if (operation.type === 'position_update') {
          const payload = operation.payload as {
            entityId: string;
            position: Omit<TrackingPosition, 'timestamp'>;
            entityType: 'driver' | 'user' | 'vehicle' | 'device';
            metadata?: Record<string, unknown>;
          };
          await this.updatePosition(
            payload.entityId,
            payload.position,
            payload.entityType,
            payload.metadata,
          );
          this.reconnectionManager.removePendingOperation(operation.id);
        } else if (operation.type === 'presence_update') {
          const payload = operation.payload as {
            entityId: string;
            status: PresenceStatus;
            entityType: 'driver' | 'user' | 'vehicle' | 'device';
          };
          await this.updatePresence(payload.entityId, payload.status, payload.entityType);
          this.reconnectionManager.removePendingOperation(operation.id);
        } else if (operation.type === 'heartbeat') {
          await this.sendHeartbeat(operation.payload as unknown as HeartbeatPayload);
          this.reconnectionManager.removePendingOperation(operation.id);
        }
      } catch (error) {
        logger.error('[TrackingService] Failed to retry operation', {
          id: operation.id,
          error,
        });
      }
    }
  }

  // ============================================
  // HELPERS
  // ============================================

  private getTableName(entityType: string): string {
    switch (entityType) {
      case 'driver':
        return 'driver_locations';
      case 'user':
        return 'user_locations';
      case 'vehicle':
        return 'vehicle_locations';
      case 'device':
        return 'device_locations';
      default:
        return 'driver_locations';
    }
  }

  private getRealtimeTopic(
    entityType: 'driver' | 'user' | 'vehicle' | 'device',
  ): RealtimeTopic {
    const topics: Record<typeof entityType, RealtimeTopic> = {
      driver: 'tracking.driver-position',
      user: 'tracking.user-position',
      vehicle: 'tracking.vehicle-position',
      device: 'tracking.device-position',
    };
    return topics[entityType];
  }

  private getIdField(entityType: string): string {
    switch (entityType) {
      case 'driver':
        return 'driver_profile_id';
      case 'user':
        return 'user_id';
      case 'vehicle':
        return 'vehicle_id';
      case 'device':
        return 'device_id';
      default:
        return 'driver_profile_id';
    }
  }

  /**
   * GATE 2: Mapeamento BANCO → APP
   * Converte schema do banco para contrato da aplicação
   * - lat → latitude
   * - lng → longitude
   */
  private mapToPosition(data: TrackingRow): TrackingPosition {
    return {
      latitude: data.lat,              // BANCO lat → APP latitude
      longitude: data.lng,             // BANCO lng → APP longitude
      accuracy: data.accuracy || 0,
      heading: data.heading,
      speed: data.speed,
      altitude: data.altitude,
      timestamp: data.updated_at || data.timestamp || new Date().toISOString(),
    };
  }

  private mapToHistoryEntry(data: TrackingRow): TrackingHistoryEntry {
    return {
      id: data.id ?? '',
      entityId: data.driver_profile_id || data.user_id || data.vehicle_id || '',
      position: this.mapToPosition(data),
      recordedAt: data.created_at || data.updated_at || new Date().toISOString(),
      source: ((data.source as 'manual' | 'gps' | 'network' | undefined) ?? 'gps'),
    };
  }
}

// Singleton instance
export const trackingService = TrackingService.getInstance();


