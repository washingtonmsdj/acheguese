import { describe, expect, it } from 'vitest';

import { deliveryTimeLabel, ratingLabel } from '../utils/storeSignals';

describe('sinais públicos da loja premium (onda 309A)', () => {
  it('não inventa nota 0.0 para loja sem avaliação', () => {
    expect(ratingLabel(0)).toBeNull();
    expect(ratingLabel(null)).toBeNull();
    expect(ratingLabel(undefined)).toBeNull();
    expect(ratingLabel(Number.NaN)).toBeNull();
    expect(ratingLabel(-1)).toBeNull();
  });

  it('exibe nota provada com uma casa', () => {
    expect(ratingLabel(4.75)).toBe('4.8');
    expect(ratingLabel(5)).toBe('5.0');
  });

  it('não inventa faixa 20-40 min sem tempo de entrega', () => {
    expect(deliveryTimeLabel(null, null)).toBeNull();
    expect(deliveryTimeLabel(undefined, undefined)).toBeNull();
    expect(deliveryTimeLabel(0, 0)).toBeNull();
    expect(deliveryTimeLabel(Number.NaN, Number.NaN)).toBeNull();
  });

  it('exibe faixa provada e extremo parcial honesto', () => {
    expect(deliveryTimeLabel(20, 40)).toBe('20-40 min');
    expect(deliveryTimeLabel(30, 30)).toBe('30 min');
    expect(deliveryTimeLabel(25, null)).toBe('25 min');
    expect(deliveryTimeLabel(null, 50)).toBe('até 50 min');
  });

  it('omite faixa invertida em vez de exibir sinal falso', () => {
    expect(deliveryTimeLabel(50, 20)).toBeNull();
  });
});
