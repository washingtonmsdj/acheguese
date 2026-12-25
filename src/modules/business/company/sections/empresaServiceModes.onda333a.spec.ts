import { describe, expect, it } from 'vitest';
import {
  getEmpresaServiceModeCaption,
  resolveEmpresaServiceModes,
} from './empresaServiceModes';

describe('resolveEmpresaServiceModes (onda333a)', () => {
  it('ausente/vazio não inventa presencial', () => {
    expect(resolveEmpresaServiceModes(undefined)).toEqual([]);
    expect(resolveEmpresaServiceModes(null)).toEqual([]);
    expect(resolveEmpresaServiceModes([])).toEqual([]);
    expect(resolveEmpresaServiceModes(['', '  '])).toEqual([]);
  });

  it('só desconhecido não vira modo provado nem come vaga do provado', () => {
    expect(resolveEmpresaServiceModes(['teletransporte'])).toEqual([]);
    expect(
      resolveEmpresaServiceModes(['x1', 'x2', 'x3', 'delivery']),
    ).toEqual(['delivery']);
  });

  it('canoniza rótulo/caixa pelo SSOT e deduplica', () => {
    expect(
      resolveEmpresaServiceModes(['Delivery', ' delivery ', 'presencial']),
    ).toEqual(['delivery', 'presencial']);
  });

  it('preserva ordem dos provados', () => {
    expect(resolveEmpresaServiceModes(['online', 'retirada'])).toEqual([
      'online',
      'retirada',
    ]);
  });
});

describe('getEmpresaServiceModeCaption (onda333a)', () => {
  it('online/domicílio não ganham legenda presencial', () => {
    expect(getEmpresaServiceModeCaption('online')).not.toMatch(/presencial/i);
    expect(getEmpresaServiceModeCaption('domicilio')).not.toMatch(
      /presencial/i,
    );
    expect(getEmpresaServiceModeCaption('presencial')).toMatch(/presencial/i);
  });

  it('desconhecido não tem legenda inventada', () => {
    expect(getEmpresaServiceModeCaption('teletransporte')).toBeNull();
    expect(getEmpresaServiceModeCaption('')).toBeNull();
  });
});
