import { describe, expect, it } from 'vitest';
import { isValidMapCoordinatePair, parseMapFocusTarget } from './mapFocusTarget';

const parse = (query: string) => parseMapFocusTarget(new URLSearchParams(query));

describe('parseMapFocusTarget', () => {
  it('sem lat/lng é ausência de foco, não erro', () => {
    expect(parse('')).toEqual({ kind: 'none' });
    expect(parse('layer=business')).toEqual({ kind: 'none' });
  });

  it('link válido carrega proveniência url e zoom clampado', () => {
    expect(parse('lat=-12.9714&lng=-38.5014&zoom=16&highlight=Padaria%20Central')).toEqual({
      kind: 'valid',
      target: {
        latitude: -12.9714,
        longitude: -38.5014,
        zoom: 16,
        name: 'Padaria Central',
        source: 'url',
      },
    });
    expect(parse('lat=-12.9&lng=-38.5&z=99')).toMatchObject({ target: { zoom: 20 } });
    expect(parse('lat=-12.9&lng=-38.5&z=1')).toMatchObject({ target: { zoom: 10 } });
    expect(parse('lat=-12.9&lng=-38.5&z=abc')).toMatchObject({ target: { zoom: 16 } });
  });

  it('coordenada parcial ou vazia é erro explícito, nunca foco silencioso', () => {
    for (const query of ['lat=-12.9', 'lng=-38.5', 'lat=&lng=-38.5', 'lat=%20&lng=-38.5']) {
      expect(parse(query)).toEqual({ kind: 'invalid', reason: 'incomplete' });
    }
  });

  it('lixo que Number() aceitaria é malformed (hex, vazio disfarçado, Infinity)', () => {
    for (const query of [
      'lat=abc&lng=-38.5',
      'lat=0x10&lng=-38.5',
      'lat=Infinity&lng=-38.5',
      'lat=-12,9&lng=-38.5',
      'lat=-12.9&lng=NaN',
    ]) {
      expect(parse(query)).toEqual({ kind: 'invalid', reason: 'malformed' });
    }
  });

  it('fora do intervalo geográfico é out-of-range', () => {
    expect(parse('lat=91&lng=0.5')).toEqual({ kind: 'invalid', reason: 'out-of-range' });
    expect(parse('lat=-12.9&lng=-181')).toEqual({ kind: 'invalid', reason: 'out-of-range' });
  });

  it('(0,0) é placeholder, não estabelecimento no Atlântico', () => {
    expect(parse('lat=0&lng=0&highlight=Loja')).toEqual({
      kind: 'invalid',
      reason: 'placeholder',
    });
    // Um eixo zero com o outro real continua válido (equador/Greenwich).
    expect(parse('lat=0&lng=-38.5').kind).toBe('valid');
    expect(parse('lat=-12.9&lng=0').kind).toBe('valid');
  });

  it('nome da URL é aparado, limitado e tem fallback honesto', () => {
    expect(parse('lat=-12.9&lng=-38.5')).toMatchObject({ target: { name: 'Estabelecimento' } });
    expect(parse('lat=-12.9&lng=-38.5&name=%20%20')).toMatchObject({
      target: { name: 'Estabelecimento' },
    });
    const long = parse(`lat=-12.9&lng=-38.5&name=${'a'.repeat(300)}`);
    expect(long.kind === 'valid' && long.target.name).toHaveLength(120);
  });
});

describe('isValidMapCoordinatePair (produtor do link)', () => {
  it('rejeita o que o consumidor rejeitaria', () => {
    for (const [lat, lng] of [
      [0, 0],
      [91, 0],
      [0, 181],
      [Number.NaN, -38.5],
      [-12.9, Number.POSITIVE_INFINITY],
      [null, -38.5],
      ['-12.9', -38.5],
      [undefined, undefined],
    ]) {
      expect(isValidMapCoordinatePair(lat, lng)).toBe(false);
    }
    expect(isValidMapCoordinatePair(-12.9714, -38.5014)).toBe(true);
  });
});
