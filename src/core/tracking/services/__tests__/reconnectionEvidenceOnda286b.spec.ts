import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ReconnectionManager } from '../ReconnectionManager';

describe('ReconnectionManager — connected só com evidência de canal (onda 286B)', () => {
  it('start sem nenhum canal registrado não afirma connected', () => {
    const manager = new ReconnectionManager();
    manager.start();

    const state = manager.getConnectionState();
    expect(state.status).toBe('disconnected');
    expect(state.lastConnectedAt).toBeUndefined();
  });

  it('canal registrado sem SUBSCRIBED é reconnecting, nunca connected', () => {
    const manager = new ReconnectionManager();
    manager.start();
    manager.registerChannel('driver-position-1');

    expect(manager.getConnectionState().status).toBe('reconnecting');
    expect(manager.getConnectionState().lastConnectedAt).toBeUndefined();
  });

  it('connected exige TODOS os canais SUBSCRIBED e notifica só transições', () => {
    const manager = new ReconnectionManager();
    const seen: string[] = [];
    manager.onConnectionStateChange((state) => seen.push(state.status));
    manager.start();
    manager.registerChannel('a');
    manager.registerChannel('b');

    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('reconnecting');

    manager.reportChannelStatus('b', 'SUBSCRIBED');
    const state = manager.getConnectionState();
    expect(state.status).toBe('connected');
    expect(state.lastConnectedAt).toBeDefined();

    // Status repetido não é transição: sem notificação duplicada (sem
    // reprocessar fila pendente à toa no consumidor).
    manager.reportChannelStatus('b', 'SUBSCRIBED');
    expect(seen).toEqual(['reconnecting', 'connected']);
  });

  it('erro de um canal derruba connected e conta a queda uma vez', () => {
    const manager = new ReconnectionManager();
    manager.start();
    manager.registerChannel('a');
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('connected');

    manager.reportChannelStatus('a', 'CHANNEL_ERROR');
    let state = manager.getConnectionState();
    expect(state.status).toBe('reconnecting');
    expect(state.reconnectAttempts).toBe(1);
    expect(state.lastDisconnectedAt).toBeDefined();

    manager.reportChannelStatus('a', 'TIMED_OUT');
    expect(manager.getConnectionState().reconnectAttempts).toBe(1);

    manager.reportChannelStatus('a', 'SUBSCRIBED');
    state = manager.getConnectionState();
    expect(state.status).toBe('connected');
    expect(state.reconnectAttempts).toBe(0);
  });

  it('remover o último canal volta a disconnected; status de canal desconhecido é ignorado', () => {
    const manager = new ReconnectionManager();
    manager.start();
    manager.registerChannel('a');
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('connected');

    manager.unregisterChannel('a');
    expect(manager.getConnectionState().status).toBe('disconnected');

    // Callback atrasado de subscription removida não ressuscita connected.
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('disconnected');
  });

  it('re-registrar o mesmo canal reseta a evidência anterior', () => {
    const manager = new ReconnectionManager();
    manager.start();
    manager.registerChannel('a');
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('connected');

    manager.registerChannel('a');
    expect(manager.getConnectionState().status).toBe('reconnecting');
  });

  it('stop volta a disconnected e descarta a fila; start seguinte não presume conexão', () => {
    const manager = new ReconnectionManager();
    manager.start();
    manager.registerChannel('a');
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    manager.addPendingOperation({
      id: 'op-1',
      type: 'position_update',
      payload: { entityId: 'driver-1' },
      timestamp: new Date().toISOString(),
    });
    expect(manager.getConnectionState().status).toBe('connected');

    manager.stop();
    expect(manager.getConnectionState().status).toBe('disconnected');
    expect(manager.getPendingOperations()).toEqual([]);

    manager.start();
    expect(manager.getConnectionState().status).toBe('disconnected');
  });

  it('evidência SUBSCRIBED anterior ao start só conta depois do start', () => {
    const manager = new ReconnectionManager();
    manager.registerChannel('a');
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    expect(manager.getConnectionState().status).toBe('disconnected');

    manager.start();
    expect(manager.getConnectionState().status).toBe('connected');
  });

  it('waitForConnected resolve false no timeout sem evidência e true com SUBSCRIBED', async () => {
    const manager = new ReconnectionManager();
    manager.start();
    await expect(manager.waitForConnected(10)).resolves.toBe(false);

    manager.registerChannel('a');
    const waiting = manager.waitForConnected(1_000);
    manager.reportChannelStatus('a', 'SUBSCRIBED');
    await expect(waiting).resolves.toBe(true);
    await expect(manager.waitForConnected(10)).resolves.toBe(true);
  });

  it('operação pendente nova substitui a anterior da mesma entidade e tipo', () => {
    const manager = new ReconnectionManager();
    const base = { type: 'position_update' as const, timestamp: new Date().toISOString() };
    manager.addPendingOperation({ ...base, id: 'op-1', payload: { entityId: 'driver-1', lat: 1 } });
    manager.addPendingOperation({ ...base, id: 'op-2', payload: { entityId: 'driver-1', lat: 2 } });
    manager.addPendingOperation({ ...base, id: 'op-3', payload: { entityId: 'driver-2', lat: 3 } });
    manager.addPendingOperation({
      id: 'op-4',
      type: 'heartbeat',
      payload: { entityId: 'driver-1' },
      timestamp: new Date().toISOString(),
    });

    const pending = manager.getPendingOperations();
    expect(pending.map((op) => op.id).sort()).toEqual(['op-2', 'op-3', 'op-4']);
  });
});
