import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('home forced-colors (onda 198)', () => {
  it('hero usa cores de sistema e esconde fundo/overlay', () => {
    const css = readFileSync('src/app/pages/NordesteHomePage.css', 'utf8');
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    expect(block).toContain('background: Canvas');
    expect(block).toContain('color: CanvasText');
    expect(block).toContain('.nh-hero-bg');
    expect(block).toContain('display: none');
  });
});
