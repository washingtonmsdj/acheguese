import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const SWITCH_DS = "src/shared/components/ui/switch.tsx";

/**
 * Onda 12 — Switch/Checkbox da gestão: área de toque de 44px sem distorcer o visual.
 *
 * Desenho (decidido antes de mexer):
 * - O Switch do design system é 44×24px (w-11 × h-6): a largura já tem 44px,
 *   a altura tem só 24px — abaixo do alvo mínimo de 44px das ondas 5–11.
 * - NÃO aumentar o trilho visual: `h-11` no trilho o deixaria quase quadrado,
 *   quebraria o curso do thumb (translate-x-5) e mexer no design system na
 *   raiz é decisão de integração (registrada desde a onda 7).
 * - Solução: área de toque invisível expandida no próprio controle, por ponto
 *   de uso — `relative` + pseudo-elemento `after:` com -inset-y-2.5 (10px
 *   acima e abaixo): 24 + 10 + 10 = 44px de altura clicável, largura segue
 *   44px, e nenhum pixel do visual muda. O pseudo-elemento é parte do botão,
 *   então o clique nele alterna o switch.
 * - Checkbox: o módulo de gastronomia NÃO usa Checkbox (nem o do design
 *   system, nem input nativo) em nenhuma superfície — classe declarada vazia
 *   e travada aqui: se um Checkbox entrar no módulo, esta spec quebra e o
 *   desenho (controle + rótulo com área de 44px) precisa ser aplicado.
 */
const HIT_AREA =
  "relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']";

const SWITCH_FILES: Record<string, number> = {
  [`${BASE}/components/delivery/DeliveryAreaForm.tsx`]: 1,
  [`${BASE}/components/hours/BusinessHoursForm.tsx`]: 1,
  [`${BASE}/components/hours/ExceptionsManager.tsx`]: 1,
  [`${BASE}/components/hours/OperationConfigForm.tsx`]: 6,
  [`${BASE}/components/menu/CategoryForm.tsx`]: 1,
  [`${BASE}/components/menu/ItemCard.tsx`]: 1,
  [`${BASE}/components/menu/ItemFormFields.tsx`]: 1,
  [`${BASE}/components/menu/ItemFormMetadataFields.tsx`]: 6,
  [`${BASE}/niches/pizzaria/components/PizzaAdminPanel.tsx`]: 8,
  [`${BASE}/pages/GastronomySetupPage.tsx`]: 3,
};

const switchTags = (source: string) =>
  [...source.matchAll(/<Switch\b[\s\S]*?\/>/g)].map((m) => m[0]);

describe("travas de fonte — Switch da gestão com área de toque de 44px (onda 12)", () => {
  it("os 29 Switches da gestão têm a área de toque expandida (24px visuais + 10px + 10px)", () => {
    let total = 0;
    for (const [file, expected] of Object.entries(SWITCH_FILES)) {
      const tags = switchTags(read(file));
      expect(tags, file).toHaveLength(expected);
      for (const tag of tags) {
        expect(tag, file).toContain(HIT_AREA);
      }
      total += tags.length;
    }
    expect(total).toBe(29);
  });

  it("o visual do Switch do design system não mudou (trilho segue h-6 w-11, thumb h-5 w-5)", () => {
    const ds = read(SWITCH_DS);
    expect(ds).toContain("h-6 w-11");
    expect(ds).toContain("h-5 w-5");
    expect(ds).not.toContain("after:-inset-y-2.5");
  });

  it("nenhum Switch da gestão usa h-11 no trilho (distorção visual recusada no desenho)", () => {
    for (const file of Object.keys(SWITCH_FILES)) {
      for (const tag of switchTags(read(file))) {
        const className = tag.match(/className="([^"]*)"/)?.[1] ?? "";
        expect(className.split(" "), file).not.toContain("h-11");
      }
    }
  });

  it("Checkbox não existe no módulo de gastronomia (classe vazia declarada e travada)", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
      });
    const files = walk(resolve(process.cwd(), BASE));
    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toContain("<Checkbox");
      expect(source, file).not.toContain('type="checkbox"');
    }
  });
});
