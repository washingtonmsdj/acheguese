/**
 * Community Rollout Service
 *
 * Integra o módulo community ao sistema de rollout.
 */

import { RolloutService } from '@/core/rollout/services/RolloutService';
import { createRolloutRepository } from '@/core/rollout/repositories/createRolloutRepository';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { communityLocationService } from './CommunityLocationService';
import { ModuleKey, RolloutStatus } from '@/core/rollout/types';
import type { EffectiveRollout } from '@/core/rollout/types';
import type { ResolvedTerritory } from '@/core/routing/hooks/useResolveTerritoryFromUrl';

// Onda 292B: erro de leitura do rollout propaga — nunca vira
// false/null ("inativo"/"sem config"). Quem consome
// (useCommunityRollout) ja tem estado de erro + refresh e bloqueia
// com motivo de erro; engolir aqui apresentava falha transitoria
// como indisponibilidade definitiva na localizacao. Inativo real
// continua false; sem localizacao continua false/null sem consulta.
export class CommunityRolloutService {
  private rolloutService: RolloutService;

  constructor() {
    this.rolloutService = new RolloutService(createRolloutRepository(), createLocationRepository());
  }

  private resolveLocationId(resolved?: ResolvedTerritory): string | null {
    if (resolved) {
      if (resolved.kind === 'location') return resolved.location.id;
      if (resolved.kind === 'group') {
        const firstMember = resolved.group.members.find((m) => m.status === 'active');
        return firstMember?.id ?? resolved.group.members[0]?.id ?? null;
      }
    }
    return communityLocationService.getActiveLocationId();
  }

  async isCommunityActive(resolved?: ResolvedTerritory): Promise<boolean> {
    const locationId = this.resolveLocationId(resolved);
    if (!locationId) return false;

    const result = await this.rolloutService.isModuleActive({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
    });
    return result.is_active;
  }

  async isCommunityActiveForLocation(locationId: string): Promise<boolean> {
    if (!locationId) return false;

    const result = await this.rolloutService.isModuleActive({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
    });
    return result.is_active;
  }

  async getCommunityRollout(resolved?: ResolvedTerritory): Promise<EffectiveRollout | null> {
    const locationId = this.resolveLocationId(resolved);
    if (!locationId) return null;

    return this.getCommunityRolloutForLocation(locationId);
  }

  async getCommunityRolloutForLocation(locationId: string): Promise<EffectiveRollout | null> {
    if (!locationId) return null;

    const result = await this.rolloutService.getEffectiveRollout({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
    });
    return result.effective_rollout;
  }

  async checkAccess(resolved?: ResolvedTerritory): Promise<{ blocked: boolean; reason?: string }> {
    const locationId = this.resolveLocationId(resolved);

    if (!locationId) {
      return { blocked: true, reason: 'Localização não selecionada' };
    }

    return this.checkAccessForLocation(locationId);
  }

  async checkAccessForLocation(locationId: string): Promise<{ blocked: boolean; reason?: string }> {
    if (!locationId) {
      return { blocked: true, reason: 'Localização não selecionada' };
    }

    const isActive = await this.isCommunityActiveForLocation(locationId);
    if (!isActive) {
      return { blocked: true, reason: 'Community não está disponível nesta localização' };
    }

    return { blocked: false };
  }

  async getCommunityConfig(
    resolved?: ResolvedTerritory,
  ): Promise<Record<string, unknown> | null> {
    const locationId = this.resolveLocationId(resolved);
    if (!locationId) return null;

    return this.getCommunityConfigForLocation(locationId);
  }

  async getCommunityConfigForLocation(locationId: string): Promise<Record<string, unknown> | null> {
    if (!locationId) return null;

    const result = await this.rolloutService.getModuleConfig({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
    });
    return result.config;
  }

  async setCommunityEnabled(locationId: string, enabled: boolean): Promise<void> {
    const effective = await this.rolloutService.getEffectiveRollout({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
    });

    await this.rolloutService.setModuleRollout({
      module_key: ModuleKey.COMMUNITY,
      location_id: locationId,
      status: enabled ? RolloutStatus.ACTIVE : RolloutStatus.INACTIVE,
      config:
        effective.effective_rollout.config && typeof effective.effective_rollout.config === 'object'
          ? effective.effective_rollout.config
          : null,
    });
  }
}

export const communityRolloutService = new CommunityRolloutService();
