import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda acessibilidade-2: tokens de TEXTO de território sobre o fundo de
// seleção (--territory-selection = --semantic-selection 47 88% 82%, usado
// por ::selection e estados selecionados) >= 4.5:1 (WCAG AA), nos dois
// temas e na paleta de alto contraste. Antes:
//  - --territory-muted (brand-text-secondary 41.569%): 4.11:1
//  - --territory-success (semantic-success 31%): 3.81:1 (e 4.49:1 no canvas)
//  - HC: --territory-success 140 100% 25%: 4.11:1; --territory-warm/
//    --territory-warning 35 100% 30%: 4.44:1 sobre a seleção HC 48 100% 75%
// Badges de status do admin/identidade usavam fundo sólido da paleta
// Tailwind (bg-emerald-600/bg-orange-500/bg-sky-600) com o texto herdado
// de --primary-foreground, que muda por tema: sky-600 falhava nos DOIS
// temas (4.37/3.94:1), emerald-600 no claro (3.63:1) e orange-500 no
// claro (2.70:1). Agora usam os pares de tokens bg-success/warning/info
// + *-foreground, >= 4.5:1 nos dois temas (provado em
// semantic-token-contrast.test.ts).
type Hsl = [number, number, number];

function blockVars(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  let depth = 0;
  let end = start;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const vars = new Map<string, string>();
  for (const m of css.slice(start, end).matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    vars.set(m[1], m[2].trim());
  }
  return vars;
}

function resolve(vars: Map<string, string>, name: string): Hsl {
  const raw = vars.get(name);
  if (!raw) throw new Error(`token ausente: ${name}`);
  const ref = raw.match(/^var\((--[\w-]+)\)$/);
  if (ref) return resolve(vars, ref[1]);
  const m = raw.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  if (!m) throw new Error(`token não-HSL: ${name} = ${raw}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function luminance([h, s, l]: Hsl): number {
  const hh = h / 360;
  const ss = s / 100;
  const ll = l / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1));
  const m = ll - c / 2;
  const seg = Math.floor(hh * 6) % 6;
  const rgb = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x],
  ][seg].map((v) => v + m);
  const lin = rgb.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

const contrast = (a: Hsl, b: Hsl) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

// Tokens usados como cor de texto nas superfícies de território.
// --territory-sun fica fora de propósito: é acento decorativo (estrelas/
// ícones), nunca texto sobre a seleção; --territory-on-image é texto
// sobre imagem/overlay, não sobre a seleção.
const TEXT_TOKENS = [
  "ink",
  "muted",
  "muted-strong",
  "brand",
  "brand-strong",
  "warm",
  "error",
  "success",
  "warning",
  "info",
  "disabled-foreground",
] as const;

describe("territory text on selection (WCAG AA)", () => {
  const css = readFileSync("src/index.css", "utf8");
  const root = blockVars(css, ":root");
  const light = new Map([...root, ...blockVars(css, ".light")]);

  for (const [theme, vars] of [
    [":root (escuro)", root],
    [".light", light],
  ] as const) {
    it(`${theme}: todo token de texto de território >= 4.5:1 sobre a seleção`, () => {
      const selection = resolve(vars, "--territory-selection");
      expect(selection).toEqual([47, 88, 82]);
      for (const name of TEXT_TOKENS) {
        const ratio = contrast(resolve(vars, `--territory-${name}`), selection);
        expect(ratio, `${theme} territory-${name} sobre selection`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${theme}: foco sobre a seleção >= 3:1 (não-texto, WCAG 1.4.11)`, () => {
      const ratio = contrast(
        resolve(vars, "--territory-focus"),
        resolve(vars, "--territory-selection"),
      );
      expect(ratio).toBeGreaterThanOrEqual(3);
    });
  }

  it("alto contraste: tokens de texto >= 4.5:1 sobre a seleção HC", () => {
    const core = readFileSync("src/styles/accessibility-core.css", "utf8");
    const hc = blockVars(core, ".accessibility-high-contrast");
    const selection = resolve(hc, "--territory-selection");
    for (const name of TEXT_TOKENS) {
      const ratio = contrast(resolve(hc, `--territory-${name}`), selection);
      expect(ratio, `HC territory-${name} sobre selection`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("badges de status do admin/identidade sem fundo sólido Tailwind cru", () => {
    const dir = "src/core/admin/identity/components/badges";
    const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));
    expect(files.length).toBeGreaterThan(0);
    let tokenBadges = 0;
    for (const file of files) {
      const src = readFileSync(`${dir}/${file}`, "utf8");
      expect(src, file).not.toMatch(/bg-(emerald|orange|sky)-[0-9]00/);
      tokenBadges += (src.match(/bg-(success|warning|info) text-\1-foreground/g) ?? []).length;
    }
    expect(tokenBadges).toBeGreaterThanOrEqual(16);
  });
});
