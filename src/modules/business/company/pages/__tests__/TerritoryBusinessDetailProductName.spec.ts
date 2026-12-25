import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = resolve(fileURLToPath(import.meta.url), '..');
const repoRoot = resolve(currentDir, '../../../../../..');

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), 'utf8');
}

/** Declaration blocks of every rule whose selector list targets the product name. */
function productNameDeclarations(css: string): string[] {
  const blocks: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = match[1].split(',').map((selector) => selector.trim());
    if (selectors.some((selector) => selector.startsWith('.bd-products') && selector.endsWith('strong'))) {
      blocks.push(match[2].replace(/\s+/g, ''));
    }
  }
  return blocks;
}

describe('TerritoryBusinessDetail product name (Produtos e serviços)', () => {
  it('premise: the catalog manager accepts product names up to 120 chars', () => {
    const manager = readProjectFile(
      'src/modules/business/dashboard/pages/BusinessCatalogPage.tsx',
    );
    expect(manager).toContain('CATALOG_FIELD_LIMITS.name');
    const service = readProjectFile(
      'src/core/business/services/businessCatalogService.ts',
    );
    expect(service).toContain('name: 120');
  });

  it('renders the full product name, without slicing it in the markup', () => {
    const detail = readProjectFile(
      'src/modules/business/company/pages/TerritoryBusinessDetail.tsx',
    );
    expect(detail).toContain('<strong>{product.name}</strong>');
    expect(detail).not.toMatch(/product\.name\.(slice|substring|substr)\(/);
  });

  it('never cuts the name in CSS: it wraps onto multiple lines instead', () => {
    const css = readProjectFile(
      'src/modules/business/company/pages/TerritoryBusinessDetail.css',
    );
    const blocks = productNameDeclarations(css);
    expect(blocks.length).toBeGreaterThan(0);

    for (const declarations of blocks) {
      // No silent truncation: a 120-char name must stay fully readable,
      // with no title/expansion affordance needed to recover the rest.
      expect(declarations).not.toContain('white-space:nowrap');
      expect(declarations).not.toContain('text-overflow:ellipsis');
      expect(declarations).not.toContain('overflow:hidden');
      expect(declarations).not.toContain('-webkit-line-clamp');
      expect(declarations).not.toContain('line-clamp');
    }

    // Long unbroken words wrap too, so nothing overflows the card.
    expect(blocks.join(';')).toContain('overflow-wrap:anywhere');
  });
});
