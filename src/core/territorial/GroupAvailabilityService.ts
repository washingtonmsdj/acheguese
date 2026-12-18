/**
 * GroupAvailabilityService
 *
 * Determina a disponibilidade de um modulo em contexto de grupo territorial.
 *
 * Regras:
 * - Avalia rollout de cada membro ativo do grupo via batch (1 query).
 * - Heranca: se membro nao tem rollout LOCAL, resolve via ancestors.
 * - full: todos os membros ativos tem o modulo ativo.
 * - partial: pelo menos um membro ativo tem o modulo ativo (OR).
 * - none: nenhum membro ativo tem o modulo ativo.
 * - active_member_ids: apenas os membros com rollout ativo.
 *
 * Erro de leitura nao vira "modulo inativo": falha ao resolver um membro
 * propaga para o chamador (query em erro), nunca rebaixa full/partial/none
 * em silencio. Payload fora do contrato (grupo de outro id, membro sem id,
 * rollout de outro modulo/membro ou status desconhecido) tambem falha
 * fechado em vez de ser apresentado como disponibilidade comprovada.
 *
 * Nao adiciona group_id em module_rollouts.
 * Nao cria atalho estrutural fora do SSOT.
 */
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import { createTerritorialGroupRepository } from '@/core/territorial/repositories/createTerritorialGroupRepository';
import { createRolloutRepository } from '@/core/rollout/repositories/createRolloutRepository';
import { RolloutService } from '@/core/rollout/services/RolloutService';
import { ModuleKey, RolloutStatus } from '@/core/rollout/types';

import type {
  GroupAvailabilityResult,
  MemberRolloutStatus,
} from './types';
import type { Location } from '@/core/location/types';

const KNOWN_MODULE_KEYS: ReadonlySet<string> = new Set(Object.values(ModuleKey));

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export class GroupAvailabilityService {
  private rolloutService: RolloutService;
  private rolloutRepo = createRolloutRepository();
  private groupRepo = createTerritorialGroupRepository();

  constructor() {
    this.rolloutService = new RolloutService(
      createRolloutRepository(),
      createLocationRepository(),
    );
  }

  /**
   * Resolve a disponibilidade de um modulo para um grupo territorial.
   *
   * Estrategia batch:
   * 1. Busca rollouts explicitos de todos os membros em 1 query.
   * 2. Membros com rollout LOCAL usam diretamente o resultado do batch.
   * 3. Membros sem rollout LOCAL resolvem heranca via RolloutService.
   */
  async getGroupModuleAvailability(
    groupId: string,
    moduleKey: ModuleKey,
  ): Promise<GroupAvailabilityResult> {
    if (!isNonBlankString(groupId)) {
      throw new Error('GroupAvailabilityService: groupId invalido');
    }
    if (!KNOWN_MODULE_KEYS.has(moduleKey)) {
      throw new Error(`GroupAvailabilityService: moduleKey desconhecida: ${String(moduleKey)}`);
    }

    const group = await this.groupRepo.findWithMembers(groupId);

    if (!group) {
      return emptyResult(groupId, moduleKey);
    }

    if (group.id !== groupId || !Array.isArray(group.members)) {
      throw new Error('GroupAvailabilityService: grupo retornado nao corresponde ao solicitado');
    }

    const activeMembers = dedupeActiveMembers(group.members);

    if (activeMembers.length === 0) {
      return emptyResult(groupId, moduleKey);
    }

    const activeMemberIds = activeMembers.map((m) => m.id);
    const explicitRollouts = await this.rolloutRepo.findByModuleAndLocations(
      moduleKey,
      activeMemberIds,
    );

    if (!(explicitRollouts instanceof Map)) {
      throw new Error('GroupAvailabilityService: rollouts explicitos fora do contrato');
    }

    const statuses: MemberRolloutStatus[] = await Promise.all(
      activeMembers.map(async (location) => {
        const explicit = explicitRollouts.get(location.id);

        if (explicit) {
          if (
            explicit.location_id !== location.id ||
            explicit.module_key !== moduleKey ||
            (explicit.status !== RolloutStatus.ACTIVE &&
              explicit.status !== RolloutStatus.INACTIVE)
          ) {
            throw new Error(
              'GroupAvailabilityService: rollout explicito nao corresponde ao membro/modulo',
            );
          }
          return { location, is_active: explicit.status === RolloutStatus.ACTIVE };
        }

        // Sem catch: erro de heranca e erro, nao "membro inativo".
        const result = await this.rolloutService.isModuleActive({
          module_key: moduleKey,
          location_id: location.id,
        });
        if (typeof result?.is_active !== 'boolean') {
          throw new Error('GroupAvailabilityService: heranca de rollout fora do contrato');
        }
        return { location, is_active: result.is_active };
      }),
    );

    const activeModuleMembers = statuses.filter((s) => s.is_active);
    const activeMemberIdsWithRollout = activeModuleMembers.map((s) => s.location.id);

    return {
      module_key: moduleKey,
      group_id: groupId,
      availability: resolveAvailability(activeModuleMembers.length, activeMembers.length),
      active_member_ids: activeMemberIdsWithRollout,
      member_statuses: statuses,
      total_active_members: activeMembers.length,
      active_module_members: activeModuleMembers.length,
    };
  }
}

function dedupeActiveMembers(members: Location[]): Location[] {
  const seen = new Set<string>();
  const active: Location[] = [];
  for (const member of members) {
    if (!member || member.status !== 'active') continue;
    if (!isNonBlankString(member.id)) {
      throw new Error('GroupAvailabilityService: membro ativo sem id valido');
    }
    if (seen.has(member.id)) continue;
    seen.add(member.id);
    active.push(member);
  }
  return active;
}

function emptyResult(groupId: string, moduleKey: ModuleKey): GroupAvailabilityResult {
  return {
    module_key: moduleKey,
    group_id: groupId,
    availability: 'none',
    active_member_ids: [],
    member_statuses: [],
    total_active_members: 0,
    active_module_members: 0,
  };
}

function resolveAvailability(
  activeModuleCount: number,
  totalActiveMembers: number,
): 'full' | 'partial' | 'none' {
  if (activeModuleCount === 0) return 'none';
  if (activeModuleCount === totalActiveMembers) return 'full';
  return 'partial';
}

export const groupAvailabilityService = new GroupAvailabilityService();
