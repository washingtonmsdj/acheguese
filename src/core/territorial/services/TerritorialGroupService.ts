/**
 * TerritorialGroupService - Serviço de gerenciamento de grupos territoriais
 *
 * SSOT para operações de grupos territoriais (agrupamentos de bairros).
 *
 * Regras:
 * - Grupos NÃO são locations fake
 * - Grupos agregam apenas districts (bairros) de uma mesma cidade
 * - Grupos têm slug próprio e status independente
 * - Membros inativos são ignorados em queries
 * - Grupo só pode ficar ativo se tiver pelo menos 1 membro válido
 */

import type {
  ITerritorialGroupRepository,
  CreateTerritorialGroupData,
  UpdateTerritorialGroupData,
} from '@/core/territorial/repositories/ITerritorialGroupRepository';
import { createTerritorialGroupRepository } from '@/core/territorial/repositories/createTerritorialGroupRepository';
import type { TerritorialGroup, TerritorialGroupWithMembers } from '@/core/territorial/contracts';
import type { Location } from '@/core/location/types';
import { createLocationRepository } from '@/core/location/repositories/createLocationRepository';
import type { ILocationRepository } from '@/core/location/repositories/ILocationRepository';
import { EntityStatus, LocationType } from '@/shared/types/enums';

export interface CreateTerritorialGroupInput {
  slug: string;
  name: string;
  description?: string;
  anchor_city_id: string;
  member_location_ids?: string[];
}

export interface UpdateTerritorialGroupInput {
  slug?: string;
  name?: string;
  description?: string | null;
  status?: EntityStatus.ACTIVE | EntityStatus.INACTIVE;
}

export interface AddMembersInput {
  group_id: string;
  location_ids: string[];
}

export interface RemoveMembersInput {
  group_id: string;
  location_ids: string[];
}

export class TerritorialGroupService {
  private repository: ITerritorialGroupRepository;
  private locationRepository: ILocationRepository;

  constructor(repository?: ITerritorialGroupRepository, locationRepository?: ILocationRepository) {
    this.repository = repository ?? createTerritorialGroupRepository();
    this.locationRepository = locationRepository ?? createLocationRepository();
  }

  private isSelectableLocality(location: Location): boolean {
    return location.type === LocationType.NEIGHBORHOOD || location.type === LocationType.DISTRICT;
  }

  /**
   * Validar membros candidatos ANTES de qualquer escrita e devolver os IDs
   * deduplicados. Sem isso, um membro inválido na criação deixava grupo
   * órfão com o slug queimado (retry falhava "already exists") e IDs
   * duplicados no replaceMembers só falhavam no insert — depois do delete
   * que já tinha esvaziado o grupo.
   */
  private async validateMemberLocations(
    anchorCityId: string,
    locationIds: string[],
  ): Promise<string[]> {
    const uniqueIds = [...new Set(locationIds)];

    for (const locationId of uniqueIds) {
      const location = await this.locationRepository.findById(locationId);

      if (!location) {
        throw new Error(`Location ${locationId} not found`);
      }

      if (!this.isSelectableLocality(location)) {
        throw new Error(`Location ${locationId} must be a neighborhood or district, got ${location.type}`);
      }

      if (location.parent_id !== anchorCityId) {
        throw new Error(`Location ${locationId} does not belong to anchor city ${anchorCityId}`);
      }

      if (String(location.status) !== EntityStatus.ACTIVE) {
        throw new Error(`Location ${locationId} is not active`);
      }
    }

    return uniqueIds;
  }

  /**
   * Buscar grupo por ID
   */
  async getGroupById(groupId: string): Promise<TerritorialGroup | null> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    return await this.repository.findById(groupId);
  }

  /**
   * Buscar grupo por slug e cidade
   */
  async getGroupBySlugAndCity(slug: string, cityId: string): Promise<TerritorialGroup | null> {
    if (!slug || !cityId) {
      throw new Error('Slug and city ID are required');
    }
    return await this.repository.findBySlugAndCity(slug, cityId);
  }

  /**
   * Buscar grupo com membros
   */
  async getGroupWithMembers(groupId: string): Promise<TerritorialGroupWithMembers | null> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    return await this.repository.findWithMembers(groupId);
  }

  /**
   * Listar membros de um grupo (apenas ativos)
   */
  async listActiveMembers(groupId: string): Promise<Location[]> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    const members = await this.repository.listMembers(groupId);
    return members.filter(m => String(m.status) === EntityStatus.ACTIVE);
  }

  /**
   * Listar todos os membros de um grupo (incluindo inativos)
   */
  async listAllMembers(groupId: string): Promise<Location[]> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    return await this.repository.listMembers(groupId);
  }

  /**
   * Buscar grupos que contêm uma localização
   */
  async findGroupsContainingLocation(locationId: string): Promise<TerritorialGroup[]> {
    if (!locationId) {
      throw new Error('Location ID is required');
    }
    return await this.repository.findGroupsContainingLocation(locationId);
  }

  /**
   * Listar todos os grupos
   */
  async listAllGroups(): Promise<TerritorialGroupWithMembers[]> {
    return await this.repository.listAll();
  }

  /**
   * Resolver IDs de bairros a partir de um grupo (apenas membros ativos)
   */
  async resolveGroupToLocationIds(groupId: string): Promise<string[]> {
    const members = await this.listActiveMembers(groupId);
    return members.map(m => m.id);
  }

  /**
   * Verificar se um bairro pertence a um grupo
   */
  async isMemberOfGroup(locationId: string, groupId: string): Promise<boolean> {
    const members = await this.repository.listMembers(groupId);
    return members.some(m => m.id === locationId);
  }

  /**
   * Verificar se um grupo está ativo
   */
  async isGroupActive(groupId: string): Promise<boolean> {
    const group = await this.repository.findById(groupId);
    return String(group?.status) === EntityStatus.ACTIVE;
  }

  // ============================================
  // WRITE OPERATIONS
  // ============================================

  /**
   * Criar grupo territorial
   *
   * Regras:
   * - Slug único por cidade
   * - Cidade âncora deve existir e ser do tipo 'city'
   * - Grupo criado como 'inactive' por padrão
   * - Membros iniciais opcionais (validados)
   */
  async createGroup(input: CreateTerritorialGroupInput): Promise<TerritorialGroup> {
    if (!input.slug || !input.name || !input.anchor_city_id) {
      throw new Error('Slug, name, and anchor_city_id are required');
    }

    const city = await this.locationRepository.findById(input.anchor_city_id);
    if (!city) {
      throw new Error(`Anchor city ${input.anchor_city_id} not found`);
    }
    if (city.type !== LocationType.CITY) {
      throw new Error(`Anchor location must be a city, got ${city.type}`);
    }

    const existing = await this.repository.findBySlugAndCity(input.slug, input.anchor_city_id);
    if (existing) {
      throw new Error(`Group with slug '${input.slug}' already exists in city ${input.anchor_city_id}`);
    }

    // Validar membros antes de criar: membro inválido não pode deixar
    // grupo órfão ocupando o slug.
    const memberIds = input.member_location_ids?.length
      ? await this.validateMemberLocations(input.anchor_city_id, input.member_location_ids)
      : [];

    const group = await this.repository.create({
      slug: input.slug,
      name: input.name,
      description: input.description,
      anchor_city_id: input.anchor_city_id,
      status: EntityStatus.INACTIVE,
    });

    if (memberIds.length > 0) {
      await this.repository.addMembers(group.id, memberIds);
    }

    return group;
  }

  /**
   * Atualizar grupo territorial
   *
   * Regras:
   * - Se mudar slug, validar unicidade por cidade
   * - Não pode ativar grupo vazio
   */
  async updateGroup(groupId: string, input: UpdateTerritorialGroupInput): Promise<TerritorialGroup> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }

    const group = await this.repository.findById(groupId);
    if (!group) {
      throw new Error(`Group ${groupId} not found`);
    }

    if (input.slug && input.slug !== group.slug) {
      const existing = await this.repository.findBySlugAndCity(input.slug, group.anchor_city_id);
      if (existing) {
        throw new Error(`Group with slug '${input.slug}' already exists in city ${group.anchor_city_id}`);
      }
    }

    if (input.status === EntityStatus.ACTIVE) {
      // Membro válido = location ativa; membros inativos são ignorados nas
      // queries, então grupo só com inativos é vazio na prática.
      const members = await this.listActiveMembers(groupId);
      if (members.length === 0) {
        throw new Error('Cannot activate group with no active members');
      }
    }

    const updateData: UpdateTerritorialGroupData = input;
    return await this.repository.update(groupId, updateData);
  }

  /** Ativar grupo; exige pelo menos um membro. */
  async activateGroup(groupId: string): Promise<TerritorialGroup> {
    return await this.updateGroup(groupId, { status: EntityStatus.ACTIVE });
  }

  /** Desativar grupo. */
  async deactivateGroup(groupId: string): Promise<TerritorialGroup> {
    return await this.updateGroup(groupId, { status: EntityStatus.INACTIVE });
  }

  /**
   * Adicionar membros ao grupo.
   * Membros devem ser bairros/districts ativos da cidade âncora.
   */
  async addMembers(groupId: string, locationIds: string[]): Promise<void> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    if (!locationIds || locationIds.length === 0) {
      throw new Error('At least one location ID is required');
    }

    const group = await this.repository.findById(groupId);
    if (!group) {
      throw new Error(`Group ${groupId} not found`);
    }

    const memberIds = await this.validateMemberLocations(group.anchor_city_id, locationIds);
    await this.repository.addMembers(groupId, memberIds);
  }

  /**
   * Remover membros do grupo.
   * Grupo ativo não pode ficar sem membro válido — mesma invariante do
   * replaceMembers, que o removeMembers contornava.
   */
  async removeMembers(groupId: string, locationIds: string[]): Promise<void> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }
    if (!locationIds || locationIds.length === 0) {
      throw new Error('At least one location ID is required');
    }

    const group = await this.repository.findById(groupId);
    if (!group) {
      throw new Error(`Group ${groupId} not found`);
    }

    const removalIds = [...new Set(locationIds)];

    if (String(group.status) === EntityStatus.ACTIVE) {
      const current = await this.repository.listMembers(groupId);
      const remainingActive = current.filter(
        (member) =>
          !removalIds.includes(member.id) &&
          String(member.status) === EntityStatus.ACTIVE,
      );
      const currentActive = current.filter(
        (member) => String(member.status) === EntityStatus.ACTIVE,
      );
      if (currentActive.length > 0 && remainingActive.length === 0) {
        throw new Error('Cannot remove all active members from active group');
      }
    }

    await this.repository.removeMembers(groupId, removalIds);
  }

  /**
   * Substituir todos os membros do grupo.
   * Valida e deduplica os novos membros antes da troca (delete+insert).
   */
  async replaceMembers(groupId: string, locationIds: string[]): Promise<void> {
    if (!groupId) {
      throw new Error('Group ID is required');
    }

    const group = await this.repository.findById(groupId);
    if (!group) {
      throw new Error(`Group ${groupId} not found`);
    }

    const memberIds = locationIds.length > 0
      ? await this.validateMemberLocations(group.anchor_city_id, locationIds)
      : [];

    if (String(group.status) === EntityStatus.ACTIVE && memberIds.length === 0) {
      throw new Error('Cannot remove all members from active group');
    }

    await this.repository.replaceMembers(groupId, memberIds);
  }
}

export const territorialGroupService = new TerritorialGroupService();
