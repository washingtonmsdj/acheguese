import { beforeEach, describe, expect, it, vi } from 'vitest';

const { from, invokeBroker, invokeNullableBroker, repo } = vi.hoisted(() => ({
  from: vi.fn(),
  invokeBroker: vi.fn(),
  invokeNullableBroker: vi.fn(),
  repo: {
    listForTerritory: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/integrations/supabase', () => ({ supabase: { from } }));
vi.mock('@/core/infrastructure/edge-functions/edgeFunctionBroker', () => ({
  invokeSupabaseBroker: invokeBroker,
  invokeNullableSupabaseBroker: invokeNullableBroker,
}));
vi.mock('./createTerritorialHighlightRepository', () => ({
  createTerritorialHighlightRepository: () => repo,
}));

import { TerritorialHighlightRepositorySupabase } from './TerritorialHighlightRepositorySupabase';
import { TerritorialHighlightService } from './TerritorialHighlightService';

const NOW = new Date().toISOString();
const row = (over: Record<string, unknown> = {}) => ({
  id: 'hl-1',
  territory_type: 'location',
  territory_ref_id: 'bairro-1',
  highlight_type: 'notice',
  entity_id: null,
  title: 'Festa do bairro',
  subtitle: null,
  image_url: null,
  cta_label: null,
  cta_url: null,
  position: 0,
  status: 'active',
  starts_at: null,
  ends_at: null,
  created_at: NOW,
  updated_at: NOW,
  ...over,
});
const query = { territory_type: 'location' as const, territory_ref_id: 'bairro-1' };

function builder(pages: Array<{ data: unknown; error: unknown; count: unknown }>) {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'or', 'order']) b[m] = vi.fn(() => b);
  b.range = vi.fn(() => Promise.resolve(pages.shift()));
  return b;
}

describe('onda344b destaques territoriais fail-closed', () => {
  const repository = new TerritorialHighlightRepositorySupabase();
  const service = new TerritorialHighlightService();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('público provado retorna; erro de leitura rejeita (não vira vazio)', async () => {
    from.mockReturnValue(builder([{ data: [row()], error: null, count: 1 }]));
    await expect(repository.listForTerritory(query)).resolves.toHaveLength(1);

    from.mockReturnValue(
      builder([{ data: null, error: { message: 'db down' }, count: null }]),
    );
    await expect(repository.listForTerritory(query)).rejects.toThrow(/destaques/i);
  });

  it('território não provado não consulta (ref vazio listava todos)', async () => {
    await expect(
      repository.listForTerritory({ territory_type: 'location', territory_ref_id: '  ' }),
    ).rejects.toThrow();
    await expect(
      repository.listForTerritory({
        territory_type: 'planeta' as never,
        territory_ref_id: 'bairro-1',
      }),
    ).rejects.toThrow();
    expect(from).not.toHaveBeenCalled();
    expect(invokeBroker).not.toHaveBeenCalled();
  });

  it('linha de outro território, inativa, expirada ou duplicada reprova a leitura', async () => {
    for (const data of [
      [row({ territory_ref_id: 'outro-bairro' })],
      [row({ status: 'inactive' })],
      [row({ ends_at: '2000-01-01T00:00:00.000Z' })],
      [row(), row()],
      [row({ title: '  ' })],
      null,
    ]) {
      from.mockReturnValue(
        builder([{ data, error: null, count: Array.isArray(data) ? data.length : null }]),
      );
      await expect(repository.listForTerritory(query)).rejects.toThrow();
    }
  });

  it('pagina até o total provado; truncamento reprova', async () => {
    const rows = Array.from({ length: 501 }, (_, i) =>
      row({ id: `hl-${i}`, position: i }),
    );
    from.mockReturnValue(
      builder([
        { data: rows.slice(0, 500), error: null, count: 501 },
        { data: rows.slice(500), error: null, count: 501 },
      ]),
    );
    await expect(repository.listForTerritory(query)).resolves.toHaveLength(501);

    from.mockReturnValue(
      builder([
        { data: rows.slice(0, 500), error: null, count: 501 },
        { data: [], error: null, count: 501 },
      ]),
    );
    await expect(repository.listForTerritory(query)).rejects.toThrow();
  });

  it('admin: falha do broker propaga e payload de outro território reprova', async () => {
    invokeBroker.mockRejectedValueOnce(new Error('broker down'));
    await expect(
      repository.listForTerritory({ ...query, only_valid: false }),
    ).rejects.toThrow('broker down');

    invokeBroker.mockResolvedValueOnce([row({ territory_type: 'group' })]);
    await expect(
      repository.listForTerritory({ ...query, only_valid: false }),
    ).rejects.toThrow();

    invokeBroker.mockResolvedValueOnce([row({ status: 'inactive' })]);
    await expect(
      repository.listForTerritory({ ...query, only_valid: false }),
    ).resolves.toHaveLength(1);
  });

  it('service: erro propaga, território resolvido sem prova não consulta', async () => {
    repo.listForTerritory.mockRejectedValueOnce(new Error('db down'));
    await expect(service.listAllForTerritory(query)).rejects.toThrow('db down');

    await expect(
      service.getHighlightsForResolved({ kind: 'group', group: { id: ' ' } } as never),
    ).rejects.toThrow();
    await expect(
      service.getHighlightsForResolved({ kind: 'planeta' } as never),
    ).rejects.toThrow();
    expect(repo.listForTerritory).toHaveBeenCalledTimes(1);
  });

  it('service: escrita sem prova não chega ao repositório', async () => {
    await expect(
      service.createHighlight({
        territory_type: 'location',
        territory_ref_id: 'bairro-1',
        highlight_type: 'inventado' as never,
        title: 'X',
      }),
    ).rejects.toThrow();
    await expect(
      service.createHighlight({
        territory_type: 'location',
        territory_ref_id: 'bairro-1',
        highlight_type: 'notice',
        title: 'X',
        starts_at: 'não-é-data',
        ends_at: NOW,
      }),
    ).rejects.toThrow();
    repo.findById.mockResolvedValueOnce(null);
    await expect(
      service.updateHighlight('hl-9', { starts_at: NOW }),
    ).rejects.toThrow();
    await expect(service.setHighlightStatus('hl-1', 'paused' as never)).rejects.toThrow();
    await expect(
      service.reorderHighlights([
        { id: 'hl-1', position: 0 },
        { id: 'hl-1', position: 1 },
      ]),
    ).rejects.toThrow();
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });
});
