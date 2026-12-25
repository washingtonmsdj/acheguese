import { describe, expect, it } from 'vitest';
import { hasProvenVerifiedSeal } from '../dataProvenance';

/**
 * Onda 324A (empresas1): a listagem por categoria decidia selo e filtro
 * "verificadas" pelo flag cru `is_verified`, ignorando o SSOT
 * `resolveVerifiedSeal` que governa a landing. O helper abaixo é o
 * predicado único dessa decisão — filtro e badge consomem o mesmo.
 */
const NOW = new Date('2026-12-18T12:00:00Z');

const fonteUnica = {
  provenance: {
    sources: [
      { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
    ],
  },
};

const duasFontesRecentes = {
  provenance: {
    sources: [
      { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2026-12-10' },
      { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2026-12-01' },
    ],
  },
};

const fontesExpiradas = {
  provenance: {
    sources: [
      { url: 'https://instagram.com/loja', method: 'instagram-oficial', captured_at: '2025-01-10' },
      { url: 'https://maps.google.com/?cid=1', method: 'google-maps', captured_at: '2025-02-01' },
    ],
  },
};

describe('hasProvenVerifiedSeal (onda 324A)', () => {
  it('fonte única com is_verified=true não ganha selo nem passa no filtro', () => {
    expect(hasProvenVerifiedSeal({ is_verified: true, metadata: fonteUnica }, NOW)).toBe(false);
  });

  it('duas fontes recentes sem flag ganham selo e passam no filtro', () => {
    expect(hasProvenVerifiedSeal({ is_verified: false, metadata: duasFontesRecentes }, NOW)).toBe(true);
  });

  it('legado sem proveniência registrada mantém o is_verified (transição do SSOT)', () => {
    expect(hasProvenVerifiedSeal({ is_verified: true, metadata: null }, NOW)).toBe(true);
    expect(hasProvenVerifiedSeal({ is_verified: true, metadata: {} }, NOW)).toBe(true);
    expect(hasProvenVerifiedSeal({ is_verified: false, metadata: null }, NOW)).toBe(false);
    expect(hasProvenVerifiedSeal({}, NOW)).toBe(false);
  });

  it('fonte expirada derruba o selo mesmo com is_verified=true', () => {
    expect(hasProvenVerifiedSeal({ is_verified: true, metadata: fontesExpiradas }, NOW)).toBe(false);
  });

  it('filtro "verificadas" da categoria usa a mesma decisão do selo', () => {
    const businesses = [
      { id: 'fonte-unica-flag', is_verified: true, metadata: fonteUnica },
      { id: 'duas-fontes-sem-flag', is_verified: false, metadata: duasFontesRecentes },
      { id: 'legado-flag', is_verified: true, metadata: null },
      { id: 'expirada-flag', is_verified: true, metadata: fontesExpiradas },
      { id: 'sem-nada', is_verified: false, metadata: null },
    ];
    const verified = businesses.filter((b) => hasProvenVerifiedSeal(b, NOW));
    expect(verified.map((b) => b.id)).toEqual(['duas-fontes-sem-flag', 'legado-flag']);
  });
});
