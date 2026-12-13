import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Pares fundo/texto dos tokens semânticos (index.css) >= 4.5:1 (WCAG AA)
// nos dois temas. Antes: no :root (escuro) destructive/success/info/accent
// com texto branco ficavam em 3.78/2.59/3.63/2.27:1; no .light o warning
// (âmbar escuro) com texto escuro ficava em 2.05:1.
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

const PAIRS = [
  "destructive",
  "success",
  "warning",
  "info",
  "primary",
  "accent",
  "secondary",
  "muted",
  "card",
  "popover",
] as const;

describe("semantic token contrast (WCAG AA)", () => {
  const css = readFileSync("src/index.css", "utf8");
  const root = blockVars(css, ":root");
  const light = new Map([...root, ...blockVars(css, ".light")]);

  for (const [theme, vars] of [
    [":root (escuro)", root],
    [".light", light],
  ] as const) {
    it(`${theme}: todo par semântico fundo/texto >= 4.5:1`, () => {
      for (const name of PAIRS) {
        const ratio = contrast(
          resolve(vars, `--${name}`),
          resolve(vars, `--${name}-foreground`),
        );
        expect(ratio, `${theme} ${name}`).toBeGreaterThanOrEqual(4.5);
      }
      const base = contrast(resolve(vars, "--background"), resolve(vars, "--foreground"));
      expect(base, `${theme} background/foreground`).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("foco visível global e alvo 44px seguem em accessibility-core.css", () => {
    const core = readFileSync("src/styles/accessibility-core.css", "utf8");
    expect(core).toContain("*:focus-visible");
    expect(core).toMatch(/button,\s*\ninput\[type="button"\][^}]*min-height:\s*44px/);
    expect(core).toMatch(/button,\s*\ninput\[type="button"\][^}]*min-width:\s*44px/);
  });
});
