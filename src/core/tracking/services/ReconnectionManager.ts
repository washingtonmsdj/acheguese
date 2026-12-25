/**
 * Estado de conexão do tracking derivado de evidência de canal.
 *
 * SSOT de transporte é o Supabase Realtime (via RealtimeService), que já
 * possui heartbeat, reconexão e backoff próprios. Este manager NÃO abre,
 * fecha nem reconecta canais e NÃO faz ping REST: ele apenas agrega o
 * status reportado por cada canal registrado e mantém a fila de operações
 * pendentes para reprocessamento quando a conexão volta a ser comprovada.
 *
 * Fail-closed: `connected` só existe com pelo menos um canal registrado e
 * TODOS os canais registrados em `SUBSCRIBED`. Sem canais, sem evidência:
 * o estado é `disconnected`, nunca um sucesso presumido. Erro/timeout/
 * fechamento de qualquer canal derruba o estado na hora.
 *
 * Autoridade de escrita (broker/CAS pós-#660) é do servidor; este estado é
 * apenas telemetria de transporte do cliente e não autoriza operação alguma.
 */
import { logger } from '@/shared/utils/logger';

// ============================================
// TIPOS
// ============================================

/** Status de canal reportado pelo transporte (espelha RealtimeService). */
export type TrackedChannelStatus =
  | 'CONNECTING'
  | 'SUBSCRIBED'
  | 'TIMED_OUT'
  | 'CLOSED'
  | 'CHANNEL_ERROR';

export interface ConnectionState {
  status: 'connected' | 'disconnected' | 'reconnecting';
  lastConnectedAt?: string;
  lastDisconnectedAt?: string;
  /** Quedas de canal desde a última conexão comprovada. */
  reconnectAttempts: number;
}

export interface PendingOperation {
  id: string;
  type: 'position_update' | 'presence_update' | 'heartbeat';
  payload: Record<string, unknown>;
  timestamp: string;
  retries: number;
}

// ============================================
// RECONNECTION MANAGER
// ============================================

export class ReconnectionManager {
  private connectionState: ConnectionState = {
    status: 'disconnected',
    reconnectAttempts: 0,
  };
  private readonly pendingOperations = new Map<string, PendingOperation>();
  private readonly channels = new Map<string, TrackedChannelStatus>();
  private readonly connectedWaiters = new Set<(connected: boolean) => void>();
  private started = false;
  private onStateChange?: (state: ConnectionState) => void;

  // ============================================
  // LIFECYCLE
  // ============================================

  /**
   * Inicia o monitoramento. Não afirma conexão: sem canal `SUBSCRIBED`
   * registrado, o estado permanece `disconnected`/`reconnecting`.
   */
  start(): void {
    if (this.started) return;
    this.started = true;
    logger.info('[ReconnectionManager] Starting connection monitoring');
    this.refreshState();
  }

  /**
   * Para o monitoramento: estado volta a `disconnected` e a fila pendente
   * é descartada (teardown explícito não deve replayar posição velha numa
   * sessão futura).
   */
  stop(): void {
    logger.info('[ReconnectionManager] Stopping connection monitoring');
    this.started = false;
    this.channels.clear();
    this.pendingOperations.clear();
    this.refreshState();
  }

  onConnectionStateChange(callback: (state: ConnectionState) => void): void {
    this.onStateChange = callback;
  }

  // ============================================
  // CHANNEL EVIDENCE
  // ============================================

  /**
   * Registra um canal cuja saúde compõe o estado. Nasce `CONNECTING`
   * (desconhecido ≠ conectado) e derruba um eventual `connected` até o
   * transporte comprovar `SUBSCRIBED`. Re-registrar o mesmo id (re-subscribe)
   * reseta a evidência anterior.
   */
  registerChannel(channelId: string): void {
    this.channels.set(channelId, 'CONNECTING');
    this.refreshState();
  }

  /**
   * Remove o canal do monitoramento. Remover o último canal volta o estado
   * a `disconnected`: sem canal não há evidência de conexão.
   */
  unregisterChannel(channelId: string): void {
    if (this.channels.delete(channelId)) {
      this.refreshState();
    }
  }

  /**
   * Recebe o status real do transporte para um canal registrado.
   * Status de canal desconhecido (callback atrasado de subscription já
   * removida) é ignorado: não pode ressuscitar um `connected` sem dono.
   */
  reportChannelStatus(channelId: string, status: TrackedChannelStatus): void {
    const previous = this.channels.get(channelId);
    if (previous === undefined) return;

    const isDrop = status === 'CHANNEL_ERROR' || status === 'TIMED_OUT';
    const wasDrop = previous === 'CHANNEL_ERROR' || previous === 'TIMED_OUT';
    if (isDrop && !wasDrop) {
      this.connectionState.reconnectAttempts += 1;
    }

    this.channels.set(channelId, status);
    this.refreshState();
  }

  /**
   * Resolve `true` somente quando `connected` for comprovado por evidência
   * de canal; `false` no timeout. Sem canais registrados nunca comprova.
   */
  waitForConnected(timeoutMs: number): Promise<boolean> {
    if (this.connectionState.status === 'connected') {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      const waiter = (connected: boolean) => {
        clearTimeout(timer);
        this.connectedWaiters.delete(waiter);
        resolve(connected);
      };
      const timer = setTimeout(() => waiter(false), timeoutMs);
      this.connectedWaiters.add(waiter);
    });
  }

  // ============================================
  // PENDING OPERATIONS
  // ============================================

  /**
   * Enfileira operação para reprocessamento na próxima conexão comprovada.
   * Uma operação nova do mesmo tipo para a mesma entidade substitui a
   * anterior: retry que falha e re-enfileira não acumula duplicatas nem
   * replaya posição superada.
   */
  addPendingOperation(operation: Omit<PendingOperation, 'retries'>): void {
    const entityId = operation.payload.entityId;
    if (typeof entityId === 'string') {
      for (const [id, pending] of this.pendingOperations) {
        if (pending.type === operation.type && pending.payload.entityId === entityId) {
          this.pendingOperations.delete(id);
        }
      }
    }
    this.pendingOperations.set(operation.id, { ...operation, retries: 0 });
    logger.debug('[ReconnectionManager] Operation queued', {
      id: operation.id,
      type: operation.type,
    });
  }

  removePendingOperation(operationId: string): void {
    this.pendingOperations.delete(operationId);
  }

  getPendingOperations(): PendingOperation[] {
    return Array.from(this.pendingOperations.values());
  }

  // ============================================
  // STATE
  // ============================================

  getConnectionState(): ConnectionState {
    return { ...this.connectionState };
  }

  private deriveStatus(): ConnectionState['status'] {
    if (!this.started || this.channels.size === 0) return 'disconnected';
    const statuses = Array.from(this.channels.values());
    if (statuses.every((status) => status === 'SUBSCRIBED')) return 'connected';
    return 'reconnecting';
  }

  private refreshState(): void {
    const next = this.deriveStatus();
    const previous = this.connectionState.status;
    if (next === previous) return;

    const now = new Date().toISOString();
    if (next === 'connected') {
      this.connectionState.lastConnectedAt = now;
      this.connectionState.reconnectAttempts = 0;
    } else if (previous === 'connected') {
      this.connectionState.lastDisconnectedAt = now;
    }
    this.connectionState.status = next;

    logger.info('[ReconnectionManager] Connection state changed', {
      status: next,
      channels: this.channels.size,
      reconnectAttempts: this.connectionState.reconnectAttempts,
    });

    if (next === 'connected') {
      for (const waiter of Array.from(this.connectedWaiters)) waiter(true);
    }
    this.onStateChange?.({ ...this.connectionState });
  }
}
