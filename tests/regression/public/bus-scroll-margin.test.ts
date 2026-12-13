import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const css = readFileSync('src/app/pages/NordesteHomePage.css', 'utf8');
describe('mobilidade pública: bloco de linhas não some atrás do header fixo', () => {
  it('.nh-bus (sem id) recebe o mesmo scroll-margin das seções com âncora', () => {
    expect(css).toContain('.nh-page [id], .nh-page .nh-bus { scroll-margin-top: 6.5rem; }');
    expect(css).toContain('.nh-page [id], .nh-page .nh-bus { scroll-margin-top: 5rem; }');
  });
});
