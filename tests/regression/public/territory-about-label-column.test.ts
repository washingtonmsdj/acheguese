import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const css = readFileSync('src/app/pages/TerritoryPortalPage.css', 'utf8');
describe('sobre o territorio: rotulo nao invade o valor (onda 213)', () => {
  it('coluna do rotulo cabe icone + "Localizacao" sem transbordar', () => {
    // O dt e flex com icone .9rem + gap .42rem + palavra unica "Localizacao"
    // (~6.4rem de min-content a .75rem/800). Coluna fixa menor que isso nao
    // encolhe a palavra: ela transborda a trilha e pinta sobre o dd.
    const rules = [...css.matchAll(/\.pt-home-about dl>div\{[^}]*grid-template-columns:([^;]+);/g)].map((m) => m[1]);
    expect(rules.length).toBeGreaterThanOrEqual(3);
    for (const cols of rules) {
      expect(cols).not.toMatch(/(^|\(|\s)(5\.5rem|6rem)(\s|,|\))/);
      expect(cols).toContain('7rem');
    }
  });
  it('valor segue em coluna flexivel com minmax(0, ...)', () => {
    const rules = [...css.matchAll(/\.pt-home-about dl>div\{[^}]*grid-template-columns:([^;]+);/g)].map((m) => m[1]);
    for (const cols of rules) expect(cols).toContain('minmax(0,');
  });
});
