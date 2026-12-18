/**
 * Mobility Rollout Service
 *
 * Verifica se o modulo mobility esta ativo no territorio corrente.
 */

import { RolloutService } from '@/core/rollout/services/RolloutService';
import { createRolloutRepository } from '@/core/rollout/repositories/createRolloutRepository';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { mobilityLocationService } from './MobilityLocationService';
import { ModuleKey } from '@/core/rollout/types';
import type { EffectiveRollout } from '@/core/rollout/types';
import { motoboyFlagService } from './MotoboyFlagService';


function isObjectRecord(
  value: Record<string, unknown> | null
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export class MobilityRolloutService {
  private rolloutService: RolloutService;

  constructor() {
    this.rolloutService = new RolloutService(
      createRolloutRepository(),
      createLocationRepository()
    );
  }

  /**
   * Verifica se o modulo mobility esta ativo para o location informado.
   * Se nao for informado, usa o contexto de localizacao ativo.
   */
  async isMobilityActive(locationId?: string | null): Promise<boolean> {
    const targetLocationId = locationId ?? mobilityLocationService.getActiveLocationId();

    if (!targetLocationId) {
      return false;
    }

    try {
      const result = await this.rolloutService.isModuleActive({
        module_key: ModuleKey.MOBILITY,
        location_id: targetLocationId,
      });

      return result.is_active;
    } catch {
      return false;
    }
  }

  /**
   * Obtem rollout efetivo do mobility na localizacao atual.
   */
  async getMobilityRollout(): Promise<EffectiveRollout | null> {
    const locationId = mobilityLocationService.getActiveLocationId();
    return this.getMobilityRolloutForLocation(locationId);
  }

  /**
   * Obtem rollout efetivo do mobility para uma localizacao explicita.
   */
  async getMobilityRolloutForLocation(
    locationId: string | null | undefined
  ): Promise<EffectiveRollout | null> {
    if (!locationId) {
      return null;
    }

    try {
      const result = await this.rolloutService.getEffectiveRollout({
        module_key: ModuleKey.MOBILITY,
        location_id: locationId,
      });

      return result.effective_rollout;
    } catch {
      return null;
    }
  }

  /**
   * Verifica acesso ao modulo mobility.
   */
  async checkAccess(): Promise<{ blocked: boolean; reason?: string }> {
    if (!mobilityLocationService.hasActiveLocation()) {
      return {
        blocked: true,
        reason: 'Localizacao nao selecionada',
      };
    }

    const isActive = await this.isMobilityActive();
    if (!isActive) {
      return {
        blocked: true,
        reason: 'Mobilidade nao esta disponivel nesta localizacao',
      };
    }

    return { blocked: false };
  }

  /**
   * Obtem configuracao do mobility para a localizacao atual.
   */
  async getMobilityConfig(): Promise<Record<string, unknown> | null> {
    const locationId = mobilityLocationService.getActiveLocationId();
    return this.getMobilityConfigForLocation(locationId);
  }

  /**
   * Obtem configuracao do mobility para uma localizacao explicita.
   */
  async getMobilityConfigForLocation(
    locationId: string | null | undefined
  ): Promise<Record<string, unknown> | null> {
    if (!locationId) {
      return null;
    }

    try {
      const result = await this.rolloutService.getModuleConfig({
        module_key: ModuleKey.MOBILITY,
        location_id: locationId,
      });

      return isObjectRecord(result.config) ? result.config : null;
    } catch {
      return null;
    }
  }

  /**
   * Intencao configurada do motoboy, sem olhar o status. NAO autoriza
   * operacao. Sem locationId, cai para a localizacao ativa (runtime);
   * a regra da flag vive no nucleo unico MotoboyFlagService (SSOT D36).
   */
  async isMotoboyConfiguredEnabled(
    locationId?: string | null
  ): Promise<boolean> {
    const targetLocationId = locationId ?? mobilityLocationService.getActiveLocationId();
    if (!targetLocationId) {
      return false;
    }
    return motoboyFlagService.isConfiguredEnabled(targetLocationId);
  }

  /** Intencao + status numa leitura so; PROPAGA erro de leitura. */
  async getMotoboyAdminState(locationId: string): Promise<{
    configuredEnabled: boolean;
    mobilityActive: boolean;
  }> {
    return motoboyFlagService.getAdminState(locationId);
  }

  /**
   * Motoboy EFETIVO: mobilidade ativa E motoboy_enabled=true.
   * Sem locationId, cai para a localizacao ativa. Fail-closed.
   */
  async isMotoboyEnabled(locationId?: string | null): Promise<boolean> {
    const targetLocationId = locationId ?? mobilityLocationService.getActiveLocationId();
    if (!targetLocationId) {
      return false;
    }
    return motoboyFlagService.isEnabled(targetLocationId);
  }

  /** Define o toggle de motoboy no config oficial do rollout mobility. */
  async setMotoboyEnabled(locationId: string, enabled: boolean): Promise<void> {
    return motoboyFlagService.setEnabled(locationId, enabled);
  }

  /** Liga/desliga o modulo de mobilidade para uma localizacao. */
  async setMobilityEnabled(locationId: string, enabled: boolean): Promise<void> {
    return motoboyFlagService.setMobilityEnabled(locationId, enabled);
  }
}

// Singleton instance
export const mobilityRolloutService = new MobilityRolloutService();
