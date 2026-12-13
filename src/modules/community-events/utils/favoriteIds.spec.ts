import { describe, expect, it } from 'vitest';
import {
  addFavoriteId,
  normalizeFavoriteIds,
  removeFavoriteId,
  restoreClearedFavorites,
  restoreFavoriteId,
} from './favoriteIds';

describe('favoriteIds', () => {
  it('normaliza aparando, descartando vazio e duplicata', () => {
    expect(normalizeFavoriteIds([' a ', 'b', 'a', '', '  ', 'b'])).toEqual(['a', 'b']);
  });

  it('adicionar duplicado ou vazio não muda a lista', () => {
    expect(addFavoriteId(['a'], 'a')).toEqual(['a']);
    expect(addFavoriteId(['a'], '  ')).toEqual(['a']);
    expect(addFavoriteId(['a'], ' b ')).toEqual(['a', 'b']);
  });

  it('rollback de remoção recoloca só o id, na posição, sem apagar mudança paralela', () => {
    // removeu 'b' (índice 1); em paralelo entrou 'd' e saiu 'a'
    const current = removeFavoriteId(['c', 'd'], 'a');
    expect(restoreFavoriteId(current, 'b', 1)).toEqual(['c', 'b', 'd']);
    // se já voltou por outro caminho, não duplica
    expect(restoreFavoriteId(['b', 'c'], 'b', 1)).toEqual(['b', 'c']);
  });

  it('rollback de limpar todos une anterior e atual sem duplicar nem perder novo', () => {
    expect(restoreClearedFavorites(['novo'], ['a', 'b'])).toEqual(['a', 'b', 'novo']);
    expect(restoreClearedFavorites(['a'], ['a', 'b'])).toEqual(['a', 'b']);
  });
});
