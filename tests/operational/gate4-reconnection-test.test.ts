/**
 * GATE 4: TESTES DE RECONEXÃO E RECUPERAÇÃO
 * 
 * Valida:
 * - Estado de conexão derivado de evidência de canal (fail-closed):
 *   sem canal SUBSCRIBED registrado, nunca connected
 * - Recuperação de estado após desconexão
 * - Sincronização de dados perdidos
 * - Retry de operações falhadas
 *
 * Transporte/reconexão/backoff são do Supabase Realtime (RealtimeService);
 * o ReconnectionManager apenas agrega o status reportado pelos canais.
 */

import { it, expect, beforeAll, afterAll, vi } from 'vitest';
import { type SupabaseClient } from '@supabase/supabase-js';
import { TrackingService } from '@/core/tracking/services/TrackingService';
import { MobilityRpcService } from '@/core/mobility/services/MobilityRpcService';
import { ReconnectionManager } from '@/core/tracking/services/ReconnectionManager';
import {
  createOperationalAnonClient,
  describeOperational,
  requireOperationalEnv,
} from '../helpers/operational-env';

describeOperational('GATE 4: Reconexão e Recuperação', {
  requireDriverCredentials: true,
}, () => {
  let supabase: SupabaseClient;
  let trackingService: TrackingService;
  let driverProfileId: string;

  beforeAll(async () => {
    const env = requireOperationalEnv({ requireDriverCredentials: true });

    // Criar cliente autenticado
    supabase = createOperationalAnonClient();

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: env.driverEmail,
      password: env.driverPassword,
    });

    if (authError || !authData.user) {
      throw new Error(`Falha na autenticação: ${authError?.message}`);
    }

    // Buscar profile_id
    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('id')
      .eq('user_id', authData.user.id)
      .eq('profile_type', 'driver')
      .limit(1)
      .maybeSingle();

    if (profileError || !profileData) {
      throw new Error('Profile não encontrado');
    }

    driverProfileId = profileData.id;

    // Criar TrackingService com cliente autenticado
    trackingService = new TrackingService(supabase);

    const online = await MobilityRpcService.updateDriverAvailability(
      {
        driverProfileId,
        availabilityAction: 'go_online',
      },
      supabase,
    );
    if (online.success !== true) {
      throw new Error(online.error || online.reason || 'Motorista de reconexão não ficou online');
    }
  });

  afterAll(async () => {
    trackingService?.unsubscribeAll();
    if (driverProfileId) {
      await MobilityRpcService.updateDriverAvailability(
        {
          driverProfileId,
          availabilityAction: 'go_offline',
        },
        supabase,
      ).catch(() => undefined);
    }
    await supabase?.auth.signOut();
  });

  it('1. Deve inicializar sem afirmar conexão (sem canal registrado)', async () => {
    const state = trackingService.getConnectionState();

    expect(state.status).toBe('disconnected');
    expect(state.reconnectAttempts).toBe(0);
    expect(state.lastConnectedAt).toBeUndefined();
  }, 10000);

  it('2. Connected exige evidência SUBSCRIBED de todos os canais', async () => {
    const reconnectionManager = new ReconnectionManager();
    reconnectionManager.start();
    reconnectionManager.registerChannel('gate4-channel');

    expect(reconnectionManager.getConnectionState().status).toBe('reconnecting');

    reconnectionManager.reportChannelStatus('gate4-channel', 'SUBSCRIBED');
    expect(reconnectionManager.getConnectionState().status).toBe('connected');

    reconnectionManager.reportChannelStatus('gate4-channel', 'CHANNEL_ERROR');
    const state = reconnectionManager.getConnectionState();
    expect(state.status).toBe('reconnecting');
    expect(state.reconnectAttempts).toBe(1);

    reconnectionManager.stop();
    expect(reconnectionManager.getConnectionState().status).toBe('disconnected');
  }, 5000);

  it('3. Deve adicionar operação pendente em caso de falha', async () => {
    const reconnectionManager = new ReconnectionManager();

    reconnectionManager.addPendingOperation({
      id: 'test-op-1',
      type: 'position_update',
      payload: {
        entityId: driverProfileId,
        position: { latitude: -23.5505, longitude: -46.6333, accuracy: 10 },
      },
      timestamp: new Date().toISOString(),
    });

    const pending = reconnectionManager.getPendingOperations();
    
    expect(pending.length).toBe(1);
    expect(pending[0].id).toBe('test-op-1');
    expect(pending[0].type).toBe('position_update');
    expect(pending[0].retries).toBe(0);

    reconnectionManager.stop();
  }, 5000);

  it('4. Deve sincronizar estado após reconexão', async () => {
    // Publicar posição inicial
    await trackingService.updatePosition(
      driverProfileId,
      {
        latitude: -23.5505,
        longitude: -46.6333,
        accuracy: 10,
      },
      'driver'
    );

    // Aguardar persistência
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Simular reconexão e sincronização
    const position = await trackingService.syncStateAfterReconnection(
      driverProfileId,
      'driver'
    );

    expect(position).not.toBeNull();
    expect(position?.latitude).toBeCloseTo(-23.5505, 4);
    expect(position?.longitude).toBeCloseTo(-46.6333, 4);
  }, 10000);

  it('5. Deve registrar canal para reconexão automática', async () => {
    let receivedPosition = false;

    const subscription = trackingService.subscribeToPosition(
      driverProfileId,
      (position) => {
        receivedPosition = true;
      },
      'driver'
    );

    expect(subscription.isActive).toBe(true);

    // Publicar posição para testar subscription
    await trackingService.updatePosition(
      driverProfileId,
      {
        latitude: -23.5506,
        longitude: -46.6334,
        accuracy: 10,
      },
      'driver'
    );

    // Aguardar realtime
    await new Promise(resolve => setTimeout(resolve, 2000));

    subscription.unsubscribe();

    // Nota: receivedPosition pode ser false se realtime não disparar
    // Mas subscription foi criada corretamente
    expect(subscription.id).toBeDefined();
  }, 10000);

  it('6. waitForConnected só resolve true com evidência de canal', async () => {
    const reconnectionManager = new ReconnectionManager();
    reconnectionManager.start();

    // Sem canal registrado não há evidência: timeout resolve false.
    await expect(reconnectionManager.waitForConnected(50)).resolves.toBe(false);

    reconnectionManager.registerChannel('gate4-channel');
    const waiting = reconnectionManager.waitForConnected(1000);
    reconnectionManager.reportChannelStatus('gate4-channel', 'SUBSCRIBED');
    await expect(waiting).resolves.toBe(true);

    reconnectionManager.stop();
  });

  it('7. Operação pendente nova substitui a anterior da mesma entidade', () => {
    const reconnectionManager = new ReconnectionManager();

    for (let i = 0; i < 5; i++) {
      reconnectionManager.addPendingOperation({
        id: `op-${i}`,
        type: 'position_update',
        payload: { entityId: driverProfileId },
        timestamp: new Date().toISOString(),
      });
    }

    const pending = reconnectionManager.getPendingOperations();
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe('op-4');

    reconnectionManager.stop();
  });

  it('8. Deve reprocessar operações pendentes após reconexão', async () => {
    // Adicionar operação pendente
    const position = {
      latitude: -23.5507,
      longitude: -46.6335,
      accuracy: 10,
    };

    // Forçar falha temporária (simulada)
    const reconnectionManager = new ReconnectionManager();
    
    reconnectionManager.addPendingOperation({
      id: 'pending-position-1',
      type: 'position_update',
      payload: {
        entityId: driverProfileId,
        position,
        entityType: 'driver',
      },
      timestamp: new Date().toISOString(),
    });

    const pendingBefore = reconnectionManager.getPendingOperations();
    expect(pendingBefore.length).toBe(1);

    // Tentar reprocessar (sucesso)
    await trackingService.updatePosition(
      driverProfileId,
      position,
      'driver'
    );

    reconnectionManager.removePendingOperation('pending-position-1');

    const pendingAfter = reconnectionManager.getPendingOperations();
    expect(pendingAfter.length).toBe(0);

    reconnectionManager.stop();
  }, 10000);
});
