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
 * - Fail-closed (onda 334B): entrada ou payload do repositório malformado,
 *   de outra identidade, duplicado ou com status desconhecido é erro —
 *   nunca território afirmado, filtrado em silêncio ou sucesso falso.
 *   Ausência comprovada continua sendo `null` nas leituras singulares.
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
import { isValidSlug } from '@/shared/validation/validators/common.validators';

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Id provado: string exata, sem espaços nas pontas nem sentinela serializada. */
function requireId(value: unknown, label: string): string {
  if (
    typeof value !== 'string' ||
    value.trim() === '' ||
    value !== value.trim() ||
    value === 'undefined' ||
    value === 'null'
  ) {
    throw new Error(`${label} is required and must be a valid id`);
  }
  return value;
}

function requireName(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} is required and must be a non-empty name`);
  }
  return value.trim();
}

function requireSlug(value: unknown, label: string): string {
  if (!isValidSlug(value)) {
    throw new Error(`${label} is required and must be a valid slug`);
  }
  return value;
}

function requireIdList(
  value: unknown,
  label: string,
  allowEmpty = false,
  dedupe = false,
): string[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0)) {
    throw new Error(`${label} must be a ${allowEmpty ? '' : 'non-empty '}array of ids`);
  }
  const ids = value.map((id) => requireId(id, label));
  if (new Set(ids).size !== ids.length) {
    // createGroup/replaceMembers deduplicam por contrato (onda 291A):
    // a troca delete+insert não pode falhar por id repetido. addMembers
    // recusa duplicado (onda 334B); removeMembers também deduplica.
    if (!dedupe) {
      throw new Error(`${label} must not contain duplicate ids`);
    }
    return [...new Set(ids)];
  }
  return ids;
}

interface ExpectedGroup {
  id?: string;
  slug?: string;
  anchorCityId?: string;
  status?: EntityStatus;
}

/** Grupo provado: forma, status conhecido e identidade pedida conferem. */
function assertGroup(value: unknown, expected: ExpectedGroup = {}): TerritorialGroup {
  if (!isRecord(value)) {
    throw new Error('Territorial group payload is malformed');
  }
  const group = value as unknown as TerritorialGroup;
  requireId(group.id, 'Group id');
  requireSlug(group.slug, 'Group slug');
  requireName(group.name, 'Group name');
  requireId(group.anchor_city_id, 'Group anchor_city_id');
  if (group.status !== EntityStatus.ACTIVE && group.status !== EntityStatus.INACTIVE) {
    throw new Error(`Territorial group ${group.id} has unknown status`);
  }
  if (group.description !== null && group.description !== undefined && typeof group.description !== 'string') {
    throw new Error(`Territorial group ${group.id} has malformed description`);
  }
  if (group.metadata !== undefined && group.metadata !== null && !isRecord(group.metadata)) {
    throw new Error(`Territorial group ${group.id} has malformed metadata`);
  }
  if (expected.id !== undefined && group.id !== expected.id) {
    throw new Error(`Territorial group identity mismatch: expected ${expected.id}, got ${group.id}`);
  }
  if (expected.slug !== undefined && group.slug !== expected.slug) {
    throw new Error(`Territorial group slug mismatch: expected ${expected.slug}, got ${group.slug}`);
  }
  if (expected.anchorCityId !== undefined && group.anchor_city_id !== expected.anchorCityId) {
    throw new Error(
      `Territorial group anchor mismatch: expected ${expected.anchorCityId}, got ${group.anchor_city_id}`,
    );
  }
  if (expected.status !== undefined && group.status !== expected.status) {
    throw new Error(`Territorial group ${group.id} status mismatch: expected ${expected.status}`);
  }
  return group;
}

/** Membro provado: bairro/district da cidade âncora, status conhecido. */
function assertMember(value: unknown, anchorCityId: string): Location {
  if (!isRecord(value)) {
    throw new Error('Territorial group member payload is malformed');
  }
  const member = value as unknown as Location;
  requireId(member.id, 'Member id');
  requireSlug(member.slug, 'Member slug');
  requireName(member.name, 'Member name');
  if (member.type !== LocationType.NEIGHBORHOOD && member.type !== LocationType.DISTRICT) {
    throw new Error(`Territorial group member ${member.id} must be a neighborhood or district, got ${String(member.type)}`);
  }
  if (String(member.status) !== EntityStatus.ACTIVE && String(member.status) !== EntityStatus.INACTIVE) {
    throw new Error(`Territorial group member ${member.id} has unknown status`);
  }
  if (member.parent_id !== anchorCityId) {
    throw new Error(`Territorial group member ${member.id} does not belong to anchor city ${anchorCityId}`);
  }
  return member;
}

function assertMembers(value: unknown, anchorCityId: string): Location[] {
  if (!Array.isArray(value)) {
    throw new Error('Territorial group members payload is malformed');
  }
  const members = value.map((member) => assertMember(member, anchorCityId));
  if (new Set(members.map((m) => m.id)).size !== members.length) {
    throw new Error('Territorial group members payload contains duplicate ids');
  }
  return members;
}

function assertGroupWithMembers(
  value: unknown,
  expected: ExpectedGroup = {},
): TerritorialGroupWithMembers {
  const group = assertGroup(value, expected);
  const members = assertMembers((value as TerritorialGroupWithMembers).members, group.anchor_city_id);
  return { ...group, members };
}

function assertGroupList(value: unknown): TerritorialGroup[] {
  if (!Array.isArray(value)) {
    throw new Error('Territorial groups payload is malformed');
  }
  const groups = value.map((group) => assertGroup(group));
  if (new Set(groups.map((g) => g.id)).size !== groups.length) {
    throw new Error('Territorial groups payload contains duplicate ids');
  }
  return groups;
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

  /** Grupo existente e provado, ou erro (grupo ausente nunca vira lista vazia). */
  private async requireGroup(groupId: string): Promise<TerritorialGroup> {
    const group = await this.repository.findById(groupId);
    if (group === null) {
      throw new Error(`Group ${groupId} not found`);
    }
    return assertGroup(group, { id: groupId });
  }

  /** Localidade pedida, provada como membro válido da cidade âncora. */
  private async requireActiveMemberLocation(locationId: string, anchorCityId: string): Promise<void> {
    const location = await this.locationRepository.findById(locationId);
    if (location === null) {
      throw new Error(`Location ${locationId} not found`);
    }
    if (!isRecord(location) || location.id !== locationId) {
      throw new Error(`Location identity mismatch: expected ${locationId}`);
    }
    if (!this.isSelectableLocality(location)) {
      throw new Error(`Location ${locationId} must be a neighborhood or district, got ${location.type}`);
    }
    assertMember(location, anchorCityId);
    if (String(location.status) !== EntityStatus.ACTIVE) {
      throw new Error(`Location ${locationId} is not active`);
    }
  }

  async getGroupById(groupId: string): Promise<TerritorialGroup | null> {
    const id = requireId(groupId, 'Group ID');
    const group = await this.repository.findById(id);
    return group === null ? null : assertGroup(group, { id });
  }

  async getGroupBySlugAndCity(slug: string, cityId: string): Promise<TerritorialGroup | null> {
    const validSlug = requireSlug(slug, 'Slug');
    const validCityId = requireId(cityId, 'City ID');
    const group = await this.repository.findBySlugAndCity(validSlug, validCityId);
    return group === null
      ? null
      : assertGroup(group, { slug: validSlug, anchorCityId: validCityId });
  }

  async getGroupWithMembers(groupId: string): Promise<TerritorialGroupWithMembers | null> {
    const id = requireId(groupId, 'Group ID');
    const group = await this.repository.findWithMembers(id);
    return group === null ? null : assertGroupWithMembers(group, { id });
  }

  /** Membros ativos provados; membro malformado/de outra cidade é erro, não filtro. */
  async listActiveMembers(groupId: string): Promise<Location[]> {
    const id = requireId(groupId, 'Group ID');
    const group = await this.requireGroup(id);
    const members = assertMembers(await this.repository.listMembers(id), group.anchor_city_id);
    return members.filter((m) => String(m.status) === EntityStatus.ACTIVE);
  }

  async listAllMembers(groupId: string): Promise<Location[]> {
    const id = requireId(groupId, 'Group ID');
    const group = await this.requireGroup(id);
    return assertMembers(await this.repository.listMembers(id), group.anchor_city_id);
  }

  async findGroupsContainingLocation(locationId: string): Promise<TerritorialGroup[]> {
    const id = requireId(locationId, 'Location ID');
    return assertGroupList(await this.repository.findGroupsContainingLocation(id));
  }

  /**
   * Inventário público: contrato do repositório é só grupos ativos.
   * Grupo inativo/malformado no payload é erro, nunca território ofertado.
   */
  async listAllGroups(): Promise<TerritorialGroupWithMembers[]> {
    const raw = await this.repository.listAll();
    if (!Array.isArray(raw)) {
      throw new Error('Territorial groups payload is malformed');
    }
    const groups = raw.map((group) =>
      assertGroupWithMembers(group, { status: EntityStatus.ACTIVE }),
    );
    if (new Set(groups.map((g) => g.id)).size !== groups.length) {
      throw new Error('Territorial groups payload contains duplicate ids');
    }
    const slugKeys = groups.map((g) => `${g.anchor_city_id}/${g.slug}`);
    if (new Set(slugKeys).size !== slugKeys.length) {
      throw new Error('Territorial groups payload contains duplicate slug in the same city');
    }
    return groups;
  }

  async resolveGroupToLocationIds(groupId: string): Promise<string[]> {
    const members = await this.listActiveMembers(groupId);
    return members.map((m) => m.id);
  }

  async isMemberOfGroup(locationId: string, groupId: string): Promise<boolean> {
    const validLocationId = requireId(locationId, 'Location ID');
    const members = await this.listAllMembers(groupId);
    return members.some((m) => m.id === validLocationId);
  }

  async isGroupActive(groupId: string): Promise<boolean> {
    const group = await this.getGroupById(groupId);
    return group !== null && group.status === EntityStatus.ACTIVE;
  }

  // ============================================
  // WRITE OPERATIONS
  // ============================================

  async createGroup(input: CreateTerritorialGroupInput): Promise<TerritorialGroup> {
    if (!isRecord(input)) {
      throw new Error('Create territorial group input is malformed');
    }
    const slug = requireSlug(input.slug, 'Slug');
    const name = requireName(input.name, 'Name');
    const anchorCityId = requireId(input.anchor_city_id, 'anchor_city_id');
    if (input.description !== undefined && typeof input.description !== 'string') {
      throw new Error('Description must be a string');
    }
    const memberIds =
      input.member_location_ids === undefined
        ? []
        : requireIdList(input.member_location_ids, 'member_location_ids', true, true);

    const city = await this.locationRepository.findById(anchorCityId);
    if (city === null) {
      throw new Error(`Anchor city ${anchorCityId} not found`);
    }
    if (!isRecord(city) || city.id !== anchorCityId) {
      throw new Error(`Anchor city identity mismatch: expected ${anchorCityId}`);
    }
    if (city.type !== LocationType.CITY) {
      throw new Error(`Anchor location must be a city, got ${city.type}`);
    }
    if (String(city.status) !== EntityStatus.ACTIVE) {
      throw new Error(`Anchor city ${anchorCityId} is not active`);
    }
    // Membros provados antes de criar: falha não deixa grupo órfão afirmado.
    for (const memberId of memberIds) {
      await this.requireActiveMemberLocation(memberId, anchorCityId);
    }

    const existing = await this.repository.findBySlugAndCity(slug, anchorCityId);
    if (existing !== null) {
      assertGroup(existing, { slug, anchorCityId });
      throw new Error(`Group with slug '${slug}' already exists in city ${anchorCityId}`);
    }

    const group = assertGroup(
      await this.repository.create({
        slug,
        name,
        description: input.description,
        anchor_city_id: anchorCityId,
        status: EntityStatus.INACTIVE,
      } satisfies CreateTerritorialGroupData),
      { slug, anchorCityId, status: EntityStatus.INACTIVE },
    );

    if (memberIds.length > 0) {
      // Membros já provados acima e grupo recém-criado assertado:
      // grava direto, sem reler o grupo pela porta pública.
      await this.repository.addMembers(group.id, memberIds);
    }

    return group;
  }

  async updateGroup(groupId: string, input: UpdateTerritorialGroupInput): Promise<TerritorialGroup> {
    const id = requireId(groupId, 'Group ID');
    if (!isRecord(input)) {
      throw new Error('Update territorial group input is malformed');
    }
    const updateData: UpdateTerritorialGroupData = {};
    if (input.slug !== undefined) updateData.slug = requireSlug(input.slug, 'Slug');
    if (input.name !== undefined) updateData.name = requireName(input.name, 'Name');
    if (input.description !== undefined) {
      if (input.description !== null && typeof input.description !== 'string') {
        throw new Error('Description must be a string or null');
      }
      updateData.description = input.description as string | null;
    }
    if (input.status !== undefined) {
      if (input.status !== EntityStatus.ACTIVE && input.status !== EntityStatus.INACTIVE) {
        throw new Error(`Unknown territorial group status: ${String(input.status)}`);
      }
      updateData.status =
        input.status === EntityStatus.ACTIVE
          ? EntityStatus.ACTIVE
          : EntityStatus.INACTIVE;
    }

    const group = await this.requireGroup(id);

    if (updateData.slug !== undefined && updateData.slug !== group.slug) {
      const existing = await this.repository.findBySlugAndCity(updateData.slug, group.anchor_city_id);
      if (existing !== null) {
        const existingGroup = assertGroup(existing, {
          slug: updateData.slug,
          anchorCityId: group.anchor_city_id,
        });
        if (existingGroup.id !== id) {
          throw new Error(
            `Group with slug '${updateData.slug}' already exists in city ${group.anchor_city_id}`,
          );
        }
      }
    }

    if (updateData.status === EntityStatus.ACTIVE) {
      // Membro válido = ativo e provado; só inativo não ativa grupo.
      const activeMembers = await this.listActiveMembers(id);
      if (activeMembers.length === 0) {
        throw new Error('Cannot activate group with no active members');
      }
    }

    const expectedStatus: EntityStatus =
      (updateData.status ?? group.status) === EntityStatus.ACTIVE
        ? EntityStatus.ACTIVE
        : EntityStatus.INACTIVE;
    return assertGroup(await this.repository.update(id, updateData), {
      id,
      slug: updateData.slug ?? group.slug,
      anchorCityId: group.anchor_city_id,
      status: expectedStatus,
    });
  }

  /** Ativar grupo; exige pelo menos um membro ativo provado. */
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
    const id = requireId(groupId, 'Group ID');
    const ids = requireIdList(locationIds, 'Location IDs');
    const group = await this.requireGroup(id);
    for (const locationId of ids) {
      await this.requireActiveMemberLocation(locationId, group.anchor_city_id);
    }
    await this.repository.addMembers(id, ids);
  }

  /**
   * Remover membros do grupo.
   * Grupo ativo não pode ficar sem membro válido — mesma invariante do
   * replaceMembers, que o removeMembers contornava.
   */
  async removeMembers(groupId: string, locationIds: string[]): Promise<void> {
    const id = requireId(groupId, 'Group ID');
    const ids = requireIdList(locationIds, 'Location IDs', false, true);
    const group = await this.requireGroup(id);
    if (group.status === EntityStatus.ACTIVE) {
      const currentActive = await this.listActiveMembers(id);
      const remaining = currentActive.filter((m) => !ids.includes(m.id));
      if (currentActive.length > 0 && remaining.length === 0) {
        throw new Error('Cannot remove all active members from active group');
      }
    }
    await this.repository.removeMembers(id, ids);
  }

  /**
   * Substituir todos os membros do grupo.
   * Valida e deduplica os novos membros antes da troca (delete+insert).
   */
  async replaceMembers(groupId: string, locationIds: string[]): Promise<void> {
    const id = requireId(groupId, 'Group ID');
    const ids = requireIdList(locationIds, 'Location IDs', true, true);
    const group = await this.requireGroup(id);

    if (group.status === EntityStatus.ACTIVE && ids.length === 0) {
      throw new Error('Cannot remove all members from active group');
    }
    for (const locationId of ids) {
      await this.requireActiveMemberLocation(locationId, group.anchor_city_id);
    }

    await this.repository.replaceMembers(id, ids);
  }
}

export const territorialGroupService = new TerritorialGroupService();
