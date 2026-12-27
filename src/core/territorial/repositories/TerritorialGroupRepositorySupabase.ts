/**
 * Canonical Supabase repository for territorial groups.
 *
 * Geographic member entities remain owned by core/location; group persistence
 * and membership persistence are owned here in core/territorial.
 */

import { supabase } from '@/integrations/supabase';
import type { SupabaseClient } from '@/integrations/supabase';
import {
  fetchAllRows,
  fetchAllRowsInChunks,
  type ExhaustiveReadResult,
} from '@/shared/utils/exhaustiveRead';
import type { Location } from '@/core/location/types';
import type { TerritorialGroup, TerritorialGroupWithMembers } from '../contracts';
import type {
  ITerritorialGroupRepository,
  CreateTerritorialGroupData,
  UpdateTerritorialGroupData,
} from './ITerritorialGroupRepository';

interface TerritorialMembershipLocationRow {
  group_id: string;
  location_id: string;
  locations: Location | null;
}

interface TerritorialMembershipGroupRow {
  group_id: string;
  territorial_groups: TerritorialGroup | null;
}

export class TerritorialGroupRepositorySupabase implements ITerritorialGroupRepository {
  private readonly db: SupabaseClient;

  constructor(client?: SupabaseClient) {
    this.db = client ?? (supabase as unknown as SupabaseClient);
  }

  async findById(groupId: string): Promise<TerritorialGroup | null> {
    const { data, error } = await this.db
      .from('territorial_groups')
      .select('*')
      .eq('id', groupId)
      .maybeSingle();
    if (error) throw error;
    return data ?? null;
  }

  async findBySlugAndCity(slug: string, cityId: string): Promise<TerritorialGroup | null> {
    const { data, error } = await this.db
      .from('territorial_groups')
      .select('*')
      .eq('slug', slug)
      .eq('anchor_city_id', cityId)
      .maybeSingle();
    if (error) throw error;
    return data ?? null;
  }

  async findWithMembers(groupId: string): Promise<TerritorialGroupWithMembers | null> {
    const [group, members] = await Promise.all([
      this.findById(groupId),
      this.listMembers(groupId),
    ]);
    return group ? { ...group, members } : null;
  }

  async listMembers(groupId: string): Promise<Location[]> {
    // Conjunto inteiro: pagina ate esgotar (teto PostgREST truncava em
    // 1000 em silencio). PK (group_id, location_id): com group_id fixo,
    // location_id e ordem total estavel entre paginas. Erro em qualquer
    // pagina rejeita — nunca devolve parcial como se fosse completo.
    const { data, error } = await fetchAllRows<TerritorialMembershipLocationRow>((from, to) =>
      this.db
        .from('territorial_group_members')
        .select('group_id, location_id, locations(*)')
        .eq('group_id', groupId)
        .order('location_id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<ExhaustiveReadResult<TerritorialMembershipLocationRow>>,
    );
    if (error) throw error;
    return (data ?? [])
      .map((row) => row.locations)
      .filter((location): location is Location => Boolean(location));
  }

  async hasMember(groupId: string, locationId: string): Promise<boolean> {
    const { data, error } = await this.db
      .from('territorial_group_members')
      .select('group_id')
      .eq('group_id', groupId)
      .eq('location_id', locationId)
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return Boolean(data);
  }

  async findGroupsContainingLocation(locationId: string): Promise<TerritorialGroup[]> {
    // Idem listMembers: com location_id fixo, group_id (PK) e ordem total.
    const { data, error } = await fetchAllRows<TerritorialMembershipGroupRow>((from, to) =>
      this.db
        .from('territorial_group_members')
        .select('group_id, territorial_groups(*)')
        .eq('location_id', locationId)
        .order('group_id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<ExhaustiveReadResult<TerritorialMembershipGroupRow>>,
    );
    if (error) throw error;
    return (data ?? [])
      .map((row) => row.territorial_groups)
      .filter((group): group is TerritorialGroup => Boolean(group));
  }

  private async listWithMembers(status?: 'active'): Promise<TerritorialGroupWithMembers[]> {
    // Painel admin promete o inventario inteiro: grupos e membros paginam
    // ate esgotar via SSOT exhaustiveRead. Sem isso, >1000 grupos ou
    // >1000 membros truncavam em silencio no teto do PostgREST e o painel
    // exibia contagens/arvore incompletas como se fossem o total.
    // Ordem total estavel: grupos por (name, id); membros pela PK
    // (group_id, location_id). Membros vao em lotes de ids
    // (fetchAllRowsInChunks) para o .in() nao estourar a URL; cada grupo
    // cai num unico lote, entao a ordem dos membros dele se preserva.
    // Erro em qualquer pagina/lote rejeita — nunca parcial.
    const { data: groups, error: groupsError } = await fetchAllRows<TerritorialGroup>(
      (from, to) => {
        let groupsQuery = this.db.from('territorial_groups').select('*');
        if (status) groupsQuery = groupsQuery.eq('status', status);
        return groupsQuery
          .order('name', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to);
      },
    );
    if (groupsError) throw groupsError;
    if (!groups || groups.length === 0) return [];

    const groupIds = groups.map((group) => group.id);
    const { data: membershipData, error: membershipError } =
      await fetchAllRowsInChunks<TerritorialMembershipLocationRow, string>(
        groupIds,
        (chunk, from, to) =>
          this.db
            .from('territorial_group_members')
            .select('group_id, location_id, locations(*)')
            .in('group_id', chunk)
            .order('group_id', { ascending: true })
            .order('location_id', { ascending: true })
            .range(from, to) as unknown as PromiseLike<
              ExhaustiveReadResult<TerritorialMembershipLocationRow>
            >,
      );

    if (membershipError) throw membershipError;

    const membersByGroup = new Map<string, Location[]>();
    for (const row of membershipData ?? []) {
      if (!row.locations) continue;
      const members = membersByGroup.get(row.group_id) ?? [];
      members.push(row.locations);
      membersByGroup.set(row.group_id, members);
    }

    return groups.map((group) => ({
      ...group,
      members: membersByGroup.get(group.id) ?? [],
    }));
  }

  /** Product/public inventory remains active-only. */
  async listAll(): Promise<TerritorialGroupWithMembers[]> {
    return this.listWithMembers('active');
  }

  /** Admin RLS may expose inactive groups; public callers still cannot see them. */
  async listAllForAdmin(): Promise<TerritorialGroupWithMembers[]> {
    return this.listWithMembers();
  }

  async create(data: CreateTerritorialGroupData): Promise<TerritorialGroup> {
    const { data: group, error } = await this.db
      .from('territorial_groups')
      .insert({
        slug: data.slug,
        name: data.name,
        description: data.description ?? null,
        anchor_city_id: data.anchor_city_id,
        status: data.status ?? 'inactive',
        metadata: data.metadata ?? {},
      })
      .select()
      .single();

    if (error) throw error;
    return group;
  }

  async update(groupId: string, data: UpdateTerritorialGroupData): Promise<TerritorialGroup> {
    const { data: group, error } = await this.db
      .from('territorial_groups')
      .update({
        ...(data.slug !== undefined && { slug: data.slug }),
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.metadata !== undefined && { metadata: data.metadata }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', groupId)
      .select()
      .single();

    if (error) throw error;
    return group;
  }

  async addMembers(groupId: string, locationIds: string[]): Promise<void> {
    if (locationIds.length === 0) return;

    const { error } = await this.db
      .from('territorial_group_members')
      .insert(locationIds.map((locationId) => ({ group_id: groupId, location_id: locationId })));

    if (error) throw error;
  }

  async removeMembers(groupId: string, locationIds: string[]): Promise<void> {
    if (locationIds.length === 0) return;

    const { error } = await this.db
      .from('territorial_group_members')
      .delete()
      .eq('group_id', groupId)
      .in('location_id', locationIds);

    if (error) throw error;
  }

  async replaceMembers(groupId: string, locationIds: string[]): Promise<void> {
    const { error: deleteError } = await this.db
      .from('territorial_group_members')
      .delete()
      .eq('group_id', groupId);

    if (deleteError) throw deleteError;
    if (locationIds.length > 0) await this.addMembers(groupId, locationIds);
  }
}
