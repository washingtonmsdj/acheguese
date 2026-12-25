import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { MobilityDispatchConfigService } from '../MobilityDispatchConfigService';

const validRide = { ride_mode: 'ride', source_type: 'passenger', is_scheduled: false };
const validMotoboy = { ride_mode: 'motoboy', source_type: 'business', is_scheduled: false };

describe('MobilityDispatchConfigService fail-closed (onda 305B)', () => {
  it('caminho feliz: ride imediata -> exclusive_offer, motoboy -> open_board', () => {
    expect(
      MobilityDispatchConfigService.determineStrategy(
        MobilityDispatchConfigService.createContext(validRide),
      ),
    ).toBe('exclusive_offer');
    expect(
      MobilityDispatchConfigService.determineStrategy(
        MobilityDispatchConfigService.createContext(validMotoboy),
      ),
    ).toBe('open_board');
  });

  it('ride_mode ausente/sujo nao vira corrida de passageiro', () => {
    for (const ride_mode of [undefined, '', 'MOTOBOY', 'delivery', null]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({
          ...validRide,
          ride_mode: ride_mode as never,
        }),
      ).toThrow(/ride_mode/);
    }
  });

  it('source_type ausente/sujo nao vira passenger', () => {
    for (const source_type of [undefined, '', 'store', null]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({
          ...validMotoboy,
          source_type: source_type as never,
        }),
      ).toThrow(/source_type/);
    }
  });

  it('is_scheduled nao-booleano nao classifica por truthiness', () => {
    for (const is_scheduled of ['false', 'true', 1, 0, null]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({
          ...validRide,
          is_scheduled: is_scheduled as never,
        }),
      ).toThrow(/is_scheduled/);
    }
  });

  it('agendada exige scheduled_for valido; imediata rejeita scheduled_for sujo', () => {
    const future = new Date(Date.now() + 24 * 3600_000).toISOString();
    expect(
      MobilityDispatchConfigService.createContext({
        ...validRide,
        is_scheduled: true,
        scheduled_for: future,
      }),
    ).toMatchObject({ isScheduled: true, isImmediate: false, scheduledFor: future });
    for (const scheduled_for of [undefined, '', 'amanha', '2026-13-40T99:99:99Z', null]) {
      expect(() =>
        MobilityDispatchConfigService.createContext({
          ...validRide,
          is_scheduled: true,
          scheduled_for: scheduled_for as never,
        }),
      ).toThrow(/scheduled_for/);
    }
    expect(() =>
      MobilityDispatchConfigService.createContext({
        ...validRide,
        scheduled_for: 'lixo',
      }),
    ).toThrow(/scheduled_for/);
    // null de linha imediata (getRideDispatchContextById) = ausencia comprovada
    expect(
      MobilityDispatchConfigService.createContext({
        ...validRide,
        scheduled_for: null as never,
      }).scheduledFor,
    ).toBeUndefined();
  });

  it('validateContext: data invalida e flags nao-booleanas sao invalidos', () => {
    const base = MobilityDispatchConfigService.createContext(validRide);
    expect(
      MobilityDispatchConfigService.validateContext({
        ...base,
        isScheduled: true,
        isImmediate: false,
        scheduledFor: 'nao-e-data',
      }).valid,
    ).toBe(false);
    expect(
      MobilityDispatchConfigService.validateContext({
        ...base,
        isScheduled: 'false' as never,
      }).valid,
    ).toBe(false);
    expect(MobilityDispatchConfigService.validateContext(base).valid).toBe(true);
  });

  it('determineStrategy sem fallback: contexto incoerente lanca', () => {
    const base = MobilityDispatchConfigService.createContext(validRide);
    expect(() =>
      MobilityDispatchConfigService.determineStrategy({
        ...base,
        rideMode: 'delivery' as never,
      }),
    ).toThrow();
    expect(() =>
      MobilityDispatchConfigService.determineStrategy({
        ...base,
        isImmediate: false,
        isScheduled: false,
      }),
    ).toThrow();
    expect(() =>
      MobilityDispatchConfigService.determineStrategy({
        ...base,
        isScheduled: true,
        isImmediate: true,
      }),
    ).toThrow();
  });

  it('estrategia desconhecida lanca em getMaxOffersPerDriver/isStrategyEnabled', () => {
    expect(() =>
      MobilityDispatchConfigService.getMaxOffersPerDriver('board' as never),
    ).toThrow(/Unknown dispatch strategy/);
    expect(() =>
      MobilityDispatchConfigService.isStrategyEnabled('board' as never),
    ).toThrow(/Unknown dispatch strategy/);
  });

  it('getGlobalConfig nao vaza a SSOT mutavel', () => {
    const leaked = MobilityDispatchConfigService.getGlobalConfig();
    leaked.exclusiveOffer.enabled = false;
    leaked.reservationBoard.minAdvanceHours = 999;
    leaked.scoring.distanceWeight = 0;
    const fresh = MobilityDispatchConfigService.getGlobalConfig();
    expect(fresh.exclusiveOffer.enabled).toBe(true);
    expect(fresh.reservationBoard.minAdvanceHours).toBe(2);
    expect(MobilityDispatchConfigService.getScoringWeights().distanceWeight).toBe(0.4);
  });
});
