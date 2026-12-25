/**
 * Onda 297A (admin-painel): leituras de grupos/membros nao podem truncar
 * no teto de 1000 linhas do PostgREST.
 *
 * O fake abaixo simula o PostgREST: sem `.range()` devolve no maximo
 * 1000 linhas, sem erro; com `.range(from, to)` devolve a fatia pedida
 * na ordem declarada. Assim, lista >1000 so volta inteira se o
 * repositorio paginar exaustivamente (SSOT exhaustiveRead), e erro numa
 * pagina intermediaria tem de rejeitar em vez de entregar parcial.
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@/integrations/supabase';
import type { Location } from '@/core/location/types';
import type { TerritorialGroup } from '../contracts';
import { TerritorialGroupRepositorySupabase } from './TerritorialGroupRepositorySupabase';

const POSTGREST_CAP = 1000;

interface MemberRow {
  group_id: string;
  location_id: string;
}

interface Call {
  table: string;
  select: string;
  orders: string[];
  range: [number, number] | null;
  inSize: number | null;
}

function pad(n: number): string {
  return String(n).padStart(5, '0');
}

function makeGroup(index: number, status: 'active' | 'inactive' = 'active'): TerritorialGroup {
  return {
    id: `g-${pad(index)}`,
    slug: `grupo-${pad(index)}`,
    name: `Grupo ${pad(index)}`,
    description: null,
    anchor_city_id: 'city-1',
    status,
    metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}

function makeLocation(id: string): Location {
  return { id, name: `Local ${id}` } as unknown as Location;
}

class FakeDb {
  readonly calls: Call[] = [];
  /** Erro injetado: tabela + `from` da pagina que deve falhar. */
  failOn: { table: string; from: number } | null = null;

  constructor(
    private readonly groups: TerritorialGroup[],
    private readonly members: MemberRow[],
  ) {}

  from(table: string) {
    return new FakeQuery(this, table, this.groups, this.members);
  }
}

class FakeQuery {
  private selectCols = '';
  private readonly eqs: Array<[string, unknown]> = [];
  private inFilter: [string, unknown[]] | null = null;
  private readonly orders: string[] = [];
  private rangeSlice: [number, number] | null = null;

  constructor(
    private readonly db: FakeDb,
    private readonly table: string,
    private readonly groups: TerritorialGroup[],
    private readonly members: MemberRow[],
  ) {}

  select(cols: string) {
    this.selectCols = cols;
    return this;
  }

  eq(col: string, value: unknown) {
    this.eqs.push([col, value]);
    return this;
  }

  in(col: string, values: unknown[]) {
    this.inFilter = [col, values];
    return this;
  }

  order(col: string) {
    this.orders.push(col);
    return this;
  }

  range(from: number, to: number) {
    this.rangeSlice = [from, to];
    return this;
  }

  then<TResult1, TResult2>(
    onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }

  private execute(): { data: unknown[] | null; error: { message: string; code: string } | null } {
    this.db.calls.push({
      table: this.table,
      select: this.selectCols,
      orders: [...this.orders],
      range: this.rangeSlice,
      inSize: this.inFilter ? this.inFilter[1].length : null,
    });

    if (
      this.db.failOn &&
      this.db.failOn.table === this.table &&
      this.rangeSlice !== null &&
      this.rangeSlice[0] === this.db.failOn.from
    ) {
      return { data: null, error: { message: 'pagina forcada a falhar', code: 'XX000' } };
    }

    let rows: Array<Record<string, unknown>> =
      this.table === 'territorial_groups'
        ? (this.groups as unknown as Array<Record<string, unknown>>)
        : (this.members as unknown as Array<Record<string, unknown>>);

    for (const [col, value] of this.eqs) {
      rows = rows.filter((row) => row[col] === value);
    }
    if (this.inFilter) {
      const [col, values] = this.inFilter;
      const allowed = new Set(values);
      rows = rows.filter((row) => allowed.has(row[col]));
    }

    rows = [...rows].sort((a, b) => {
      for (const col of this.orders) {
        const cmp = String(a[col]).localeCompare(String(b[col]));
        if (cmp !== 0) return cmp;
      }
      return 0;
    });

    // Teto do PostgREST: sem range, no maximo 1000, sem sinal de corte.
    const [from, to] = this.rangeSlice ?? [0, POSTGREST_CAP - 1];
    const page = rows.slice(from, to + 1);

    const groupById = new Map(this.groups.map((group) => [group.id, group]));
    const data = page.map((row) => {
      if (this.table !== 'territorial_group_members') return row;
      if (this.selectCols.includes('locations(*)')) {
        return { ...row, locations: makeLocation(String(row.location_id)) };
      }
      if (this.selectCols.includes('territorial_groups(*)')) {
        return { ...row, territorial_groups: groupById.get(String(row.group_id)) ?? null };
      }
      return row;
    });

    return { data, error: null };
  }
}

function makeRepo(db: FakeDb): TerritorialGroupRepositorySupabase {
  return new TerritorialGroupRepositorySupabase(db as unknown as SupabaseClient);
}

describe('TerritorialGroupRepositorySupabase — leitura exaustiva (onda 297A)', () => {
  it('listAllForAdmin devolve >1000 grupos e >1000 membros sem truncar', async () => {
    const groups = Array.from({ length: 1100 }, (_, i) => makeGroup(i, i % 10 === 0 ? 'inactive' : 'active'));
    const members: MemberRow[] = groups.map((group, i) => ({
      group_id: group.id,
      location_id: `loc-${pad(i)}`,
    }));
    // Primeiro grupo concentra membros alem do teto dentro do seu lote.
    for (let i = 0; i < 1500; i += 1) {
      members.push({ group_id: groups[0].id, location_id: `extra-${pad(i)}` });
    }
    const db = new FakeDb(groups, members);

    const result = await makeRepo(db).listAllForAdmin();

    expect(result).toHaveLength(1100);
    expect(new Set(result.map((group) => group.id)).size).toBe(1100);
    expect(result[0].members).toHaveLength(1501);
    expect(result.reduce((total, group) => total + group.members.length, 0)).toBe(2600);
    // Ordem (name, id) preservada entre paginas.
    expect(result.map((group) => group.name)).toEqual(
      [...result.map((group) => group.name)].sort(),
    );

    const groupCalls = db.calls.filter((call) => call.table === 'territorial_groups');
    expect(groupCalls.map((call) => call.range)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(groupCalls[0].orders).toEqual(['name', 'id']);

    const memberCalls = db.calls.filter((call) => call.table === 'territorial_group_members');
    // .in() fatiado (<=100 ids por lote) e lote do 1o grupo paginado.
    expect(memberCalls.every((call) => (call.inSize ?? 0) <= 100)).toBe(true);
    expect(memberCalls.some((call) => call.range?.[0] === 1000)).toBe(true);
    expect(memberCalls[0].orders).toEqual(['group_id', 'location_id']);
  });

  it('listAll mantem active-only paginando alem de 1000', async () => {
    const groups = Array.from({ length: 1200 }, (_, i) =>
      makeGroup(i, i < 1050 ? 'active' : 'inactive'),
    );
    const db = new FakeDb(groups, []);

    const result = await makeRepo(db).listAll();

    expect(result).toHaveLength(1050);
    expect(result.every((group) => group.status === 'active')).toBe(true);
  });

  it('listMembers pagina alem de 1000 com ordem total por location_id', async () => {
    const members: MemberRow[] = Array.from({ length: 2500 }, (_, i) => ({
      group_id: 'g-alvo',
      location_id: `loc-${pad(2499 - i)}`, // insercao invertida de proposito
    }));
    const db = new FakeDb([], members);

    const result = await makeRepo(db).listMembers('g-alvo');

    expect(result).toHaveLength(2500);
    expect(result[0].id).toBe('loc-00000');
    expect(result[2499].id).toBe('loc-02499');
    expect(db.calls.map((call) => call.range)).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(db.calls[0].orders).toEqual(['location_id']);
  });

  it('findGroupsContainingLocation pagina alem de 1000 com ordem total por group_id', async () => {
    const groups = Array.from({ length: 1300 }, (_, i) => makeGroup(i));
    const members: MemberRow[] = groups.map((group) => ({
      group_id: group.id,
      location_id: 'loc-comum',
    }));
    const db = new FakeDb(groups, members);

    const result = await makeRepo(db).findGroupsContainingLocation('loc-comum');

    expect(result).toHaveLength(1300);
    expect(new Set(result.map((group) => group.id)).size).toBe(1300);
    expect(db.calls.map((call) => call.range)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(db.calls[0].orders).toEqual(['group_id']);
  });

  it('erro em pagina intermediaria de grupos rejeita (nunca parcial)', async () => {
    const groups = Array.from({ length: 1100 }, (_, i) => makeGroup(i));
    const db = new FakeDb(groups, []);
    db.failOn = { table: 'territorial_groups', from: 1000 };

    await expect(makeRepo(db).listAllForAdmin()).rejects.toMatchObject({ code: 'XX000' });
  });

  it('erro em pagina intermediaria de membros rejeita (nunca parcial)', async () => {
    const members: MemberRow[] = Array.from({ length: 1500 }, (_, i) => ({
      group_id: 'g-alvo',
      location_id: `loc-${pad(i)}`,
    }));
    const db = new FakeDb([], members);
    db.failOn = { table: 'territorial_group_members', from: 1000 };

    await expect(makeRepo(db).listMembers('g-alvo')).rejects.toMatchObject({ code: 'XX000' });
  });

  it('erro em lote de membros do listWithMembers rejeita (nunca parcial)', async () => {
    const groups = [makeGroup(0), makeGroup(1)];
    const members: MemberRow[] = Array.from({ length: 1500 }, (_, i) => ({
      group_id: groups[0].id,
      location_id: `loc-${pad(i)}`,
    }));
    const db = new FakeDb(groups, members);
    db.failOn = { table: 'territorial_group_members', from: 1000 };

    await expect(makeRepo(db).listAllForAdmin()).rejects.toMatchObject({ code: 'XX000' });
  });

  it('conjunto vazio continua vazio sem consultar membros', async () => {
    const db = new FakeDb([], []);

    await expect(makeRepo(db).listAllForAdmin()).resolves.toEqual([]);
    expect(db.calls.filter((call) => call.table === 'territorial_group_members')).toHaveLength(0);
  });
});
