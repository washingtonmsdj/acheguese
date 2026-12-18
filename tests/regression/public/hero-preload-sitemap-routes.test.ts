import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('hero preload responsivo + sitemap sistemas principais', () => {
  it('preload com imagesrcset 768w/1536w e sem canonical estático (onda 7)', () => {
    const html = read('index.html');
    expect(html).toContain('rel="preload" as="image"');
    expect(html).toContain('achegue-se-community-hero-v1-768.webp 768w');
    expect(html).toContain('achegue-se-community-hero-v1.webp 1536w');
    expect(html).not.toContain('rel="canonical"');
  });
  it('variante 768w leve (<90KB, -60% vs original)', () => {
    const small = statSync('public/images/home/achegue-se-community-hero-v1-768.webp').size;
    const full = statSync('public/images/home/achegue-se-community-hero-v1.webp').size;
    expect(small).toBeLessThan(90_000);
    expect(small).toBeLessThan(full * 0.4);
  });
  it('srcSet nas páginas hero', () => {
    for (const p of ['src/app/pages/TerritoryEntryPage.tsx', 'src/app/pages/ComoFuncionaPage.tsx']) {
      expect(read(p)).toContain('srcSet="/images/home/achegue-se-community-hero-v1-768.webp 768w');
    }
  });
  it('sitemap so anuncia superficies com rota publica real', () => {
    const gen = read('src/core/routing/seo/generateSitemap.ts');
    // Areas ativas do portal (top-level) + territoriais com rota real.
    for (const s of ['business', 'gastronomy', 'services', 'events', 'map', 'nearby']) {
      expect(gen).toContain(`'${s}'`);
    }
    // Pausados sem rota publica nao sao superficie do sitemap.
    for (const s of ['mobility', 'community', 'classifieds', 'jobs', 'education', 'touristPoints']) {
      expect(gen).not.toContain(`surface: '${s}'`);
      expect(read('tools/release/generate-sitemap.ts')).not.toContain(`case "${s}":`);
    }
  });
});
