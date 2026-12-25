import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('home forced-colors (onda 198)', () => {
  it('casas do morro, bairros, atalhos e busca ganham contorno do sistema', () => {
    const css = readFileSync('src/app/pages/NordesteIdentity.css', 'utf8');
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    for (const selector of ['.nh-hill .community-house', '.nh-hood', '.nh-quick-chip', '.nh-search-go']) {
      expect(block).toContain(selector);
    }
    expect(block).toContain('border: 1px solid ButtonText');
  });
});
