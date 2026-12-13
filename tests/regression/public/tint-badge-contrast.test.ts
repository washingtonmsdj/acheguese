import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Tint badges de DriverCard/VerificationCard (bg-<cor>-500/10 +
// text-<cor>-600): medidos par a par sobre o fundo real do card, TODOS
// ficavam abaixo do WCAG AA (4.5:1) em pelo menos um tema — red 2.93/4.24,
// green 3.96/3.03, yellow 4.34/2.75, teal 3.52/3.42, blue 2.65/4.61
// (escuro/claro). Texto branco sobre o botao bg-green-600 ficava em 3.30:1.
// Correcao: migrar pros pares solidos de tokens semanticos (mesmo desenho
// da onda de badges de identidade), que passam nos dois temas.
type Hsl = [number, number, number];
type Rgb = [number, number, number];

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

function hslToRgb([h, s, l]: Hsl): Rgb {
  const hh = (h / 360) % 1;
  const ss = s / 100;
  const ll = l / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh * 6) % 2) - 1));
  const m = ll - c / 2;
  const seg = Math.floor(hh * 6) % 6;
  return (
    [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x],
    ][seg].map((v) => v + m) as Rgb
  );
}

function hexToRgb(hex: string): Rgb {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
}

function luminance(rgb: Rgb): number {
  const lin = rgb.map((v) =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

const contrastRgb = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};
const contrastHsl = (a: Hsl, b: Hsl) => contrastRgb(hslToRgb(a), hslToRgb(b));

// Paleta Tailwind crua dos tint badges antigos: [cor-500, cor-600].
const TINTS: Record<string, [string, string]> = {
  red: ["ef4444", "dc2626"],
  green: ["22c55e", "16a34a"],
  yellow: ["eab308", "ca8a04"],
  teal: ["14b8a6", "0d9488"],
  blue: ["3b82f6", "2563eb"],
};

const TOKEN_PAIRS = [
  "success",
  "warning",
  "info",
  "destructive",
  "secondary",
] as const;

describe("tint badges DriverCard/VerificationCard (WCAG AA)", () => {
  const css = readFileSync("src/index.css", "utf8");
  const themes: Array<[string, Map<string, string>]> = [
    [":root (escuro)", blockVars(css, ":root")],
    [
      ".light",
      new Map([
        ...blockVars(css, ":root"),
        ...blockVars(css, ".light"),
      ]),
    ],
  ];

  it("documenta a falha: texto -600 sobre tinta de 10% nao fecha 4.5:1 nos dois temas", () => {
    for (const [theme, vars] of themes) {
      const card = hslToRgb(resolve(vars, "--card"));
      for (const [name, [c500, c600]] of Object.entries(TINTS)) {
        const tint = hexToRgb(c500).map(
          (v, i) => 0.1 * v + 0.9 * card[i],
        ) as Rgb;
        const ratio = contrastRgb(hexToRgb(c600), tint);
        // Nenhum par antigo pode ser reintroduzido como "ok": ou falha
        // neste tema, ou falha no outro (blue so passa no claro).
        if (theme === ":root (escuro)") {
          expect(ratio, `${theme} ${name}`).toBeLessThan(4.5);
        }
      }
    }
    // Branco sobre bg-green-600 (botao Aprovar antigo): 3.30:1.
    expect(contrastRgb([1, 1, 1], hexToRgb("16a34a"))).toBeLessThan(4.5);
  });

  for (const [theme, vars] of themes) {
    it(`${theme}: pares solidos de tokens usados nos badges >= 4.5:1`, () => {
      for (const name of TOKEN_PAIRS) {
        const ratio = contrastHsl(
          resolve(vars, `--${name}`),
          resolve(vars, `--${name}-foreground`),
        );
        expect(ratio, `${theme} ${name}`).toBeGreaterThanOrEqual(4.5);
      }
      // Botao "Reativar": texto success sobre o fundo do card.
      const ratio = contrastHsl(
        resolve(vars, "--success"),
        resolve(vars, "--card"),
      );
      expect(ratio, `${theme} text-success/card`).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("nenhum tint badge cru resta em DriverCard/VerificationCard", () => {
    const driver = readFileSync(
      "src/core/admin/drivers/components/cards/DriverCard.tsx",
      "utf8",
    );
    const verification = readFileSync(
      "src/core/verification/components/VerificationCard.tsx",
      "utf8",
    );
    const tintBadge =
      /bg-(red|green|yellow|teal|blue)-500\/10 text-(red|green|yellow|teal|blue)-600/;
    expect(driver).not.toMatch(tintBadge);
    expect(verification).not.toMatch(tintBadge);
    expect(driver).not.toContain("text-green-600");
    expect(verification).not.toContain("bg-green-600");
    expect(verification).not.toContain("text-red-600");
    for (const token of [
      "bg-destructive text-destructive-foreground",
      "bg-success text-success-foreground",
      "bg-warning text-warning-foreground",
      "bg-info text-info-foreground",
    ]) {
      expect(driver + verification, token).toContain(token);
    }
    expect(driver).toContain("bg-secondary text-secondary-foreground");
  });
});
