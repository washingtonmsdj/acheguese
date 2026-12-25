import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@/integrations/supabase', () => ({
  supabase: { functions: { invoke } },
  resolveSupabaseFunctionErrorMessage: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/shared/utils/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn() },
}));

import {
  toggleGroupSelector,
  toggleLocationSelector,
  updateMetadataFlag,
} from './territorial.mutations';

const ID = 'loc-1';

describe('territorial.mutations fail-closed (onda 337B)', () => {
  beforeEach(() => {
    invoke.mockReset();
    invoke.mockResolvedValue({
      data: {
        success: true,
        location: { id: ID, metadata: { is_selector_active: true } },
        group: { id: ID, metadata: { is_selector_active: true } },
      },
      error: null,
    });
  });

  it.each([
    ['tabela desconhecida nao vira grupo', 'businesses', ID, 'is_selector_active', true],
    ['tabela vazia', '', ID, 'is_selector_active', true],
    ['tabela nao-string', null, ID, 'is_selector_active', true],
    ['flag fora do SSOT', 'locations', ID, 'is_public', true],
    ['flag vazia', 'locations', ID, '', true],
    ['valor string "false" nao e booleano', 'locations', ID, 'is_navigable', 'false'],
    ['valor numerico', 'locations', ID, 'is_navigable', 1],
    ['id em branco', 'locations', '  ', 'is_navigable', true],
    ['id sentinela undefined', 'locations', 'undefined', 'is_navigable', true],
    ['id sentinela null', 'territorial_groups', 'null', 'is_navigable', true],
    ['id nao-string', 'locations', 42, 'is_navigable', true],
    ['id com espacos ao redor', 'locations', ` ${ID} `, 'is_navigable', true],
    ['id com espaco interno', 'locations', 'loc 1', 'is_navigable', true],
  ])('%s: rejeita sem invocar o Edge', async (_label, table, id, flag, value) => {
    await expect(
      updateMetadataFlag(table as never, id as never, flag as never, value as never),
    ).rejects.toThrow('Parametros invalidos');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('toggle com id sentinela ou valor nao-booleano nao invoca o Edge', async () => {
    await expect(toggleLocationSelector('undefined', true)).rejects.toThrow(
      'Parametros invalidos',
    );
    await expect(toggleGroupSelector(ID, 'true' as never)).rejects.toThrow(
      'Parametros invalidos',
    );
    expect(invoke).not.toHaveBeenCalled();
  });

  it('alvo provado de location invoca a funcao de location e devolve a entidade', async () => {
    const entity = await updateMetadataFlag('locations', ID, 'is_selector_active', true);
    expect(invoke).toHaveBeenCalledWith('territorial-update-location-visibility', {
      body: { id: ID, locationId: ID, flag: 'is_selector_active', value: true },
    });
    expect(entity.id).toBe(ID);
  });

  it('alvo provado de grupo invoca a funcao de grupo', async () => {
    await toggleGroupSelector(ID, true);
    expect(invoke).toHaveBeenCalledWith('territorial-update-group-visibility', {
      body: { id: ID, groupId: ID, flag: 'is_selector_active', value: true },
    });
  });
});
