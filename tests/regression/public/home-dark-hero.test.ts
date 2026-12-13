import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const css = readFileSync('src/app/pages/NordesteHomePage.css', 'utf8');
describe('home escura (onda 202)', () => {
  it('hero, chips e tabbar usam fundo escuro fixo no tema escuro', () => {
    expect(css).toContain('.dark .nh-hero-overlay');
    expect(css).toContain('hsl(178 55% 12% / 0.99)');
    expect(css).toContain('.dark .nh-quick-chip');
    expect(css).toContain('.dark .nh-tabbar { background: hsl(178 55% 10% / 0.94); }');
    expect(css).toContain('.dark .nh-search-go { background: hsl(178 55% 18%); }');
  });
  it('secoes brand usam fundo escuro fixo no tema escuro (onda 204)', () => {
    for (const sel of ['.dark .nh-hoods', '.dark .nh-community', '.dark .nh-footer', '.dark .nh-bus', '.dark .nh-bento--commerce', '.dark .nh-emergency-item', '.dark .nh-chip[aria-pressed="true"]']) expect(css).toContain(sel);
    expect(css).toContain('.dark .nh-page .nh-opps');
  });
  it('comunidade/manifesto sobre sol usam sun-ink fixo (onda 206)', () => {
    const blk = css.slice(css.indexOf('.nh-community-cta {'), css.indexOf('.nh-footer {'));
    expect(blk).toContain('hsl(var(--territory-sun-ink))');
    expect(blk).not.toContain('var(--territory-ink)');
  });
  it('texto sobre fundo sol usa sun-ink fixo (onda 207)', () => {
    const sels = ['.nh-skip', '.nh-btn-primary', '.nh-cta-main', '.nh-module-card--business', '.nh-bus-code', '.nh-opp-badge', '.nh-agenda .nh-agenda-date', '.nh-agenda .nh-agenda-day', '.nh-circuit-cta', '.nh-backtop', '.nh-bento--food', '.nh-bento-live', '.nh-agenda .nh-see-all:hover', '.nh-area-card-go'];
    for (const sel of sels) {
      const start = css.indexOf('\n' + sel + ' {');
      expect(start, sel).toBeGreaterThanOrEqual(0);
      const blk = css.slice(start, css.indexOf('}', start));
      expect(blk, sel).toContain('hsl(var(--territory-sun-ink))');
      expect(blk, sel).not.toContain('var(--territory-ink)');
      expect(blk, sel).not.toContain('var(--territory-brand-strong)');
    }
  });
});
