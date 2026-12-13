import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Onda 4 — tint badges de admin, gastronomia e classificados, medidos par
// a par sobre o fundo real (--card, dos dois temas):
//
// FALHAVA e foi corrigido:
// - MenuItemCard/ReviewCard: text-amber-700/text-emerald-700 sobre tinta
//   de 10% SEM variante dark — no escuro ficava 2.59/2.41:1. Correcao:
//   dark:text-*-400 (mesmo par -700/-400 que ja passava em GastronomyCard
//   e ClassificadoCard: 4.65–5.68 no claro, 5.11–7.78 no escuro).
// - GastronomyCard overlay (sobre a foto): branco sobre bg-emerald-500/90
//   = 2.54:1 e sobre bg-amber-500/90 = 2.15:1; status branco sobre
//   bg-red-500/90 = 3.76:1 (texto de 10px). Migrados pros pares solidos
//   bg-success/bg-warning/bg-destructive + *-foreground.
// - GastronomyCard textos soltos: "Gratis" text-emerald-600 no claro =
//   3.77:1; status text-red-500 = 3.76 (claro) / 4.12 (escuro). Viraram
//   -700 (claro) / -400 (escuro).
// - DriverCancellationMetrics: numero grande text-orange-500 no claro =
//   2.80:1 (abaixo ate do minimo de texto grande, 3:1) e "Expira"
//   text-red-600 = 4.41 (claro, sobre bg-red-50) / 3.32 (escuro).
// - OrderPublicReviewPanel: painel bg-amber-50/60 e caixa bg-white sem
//   variante dark — ganharam dark:bg-amber-950/20 e dark:bg-card.
//
// MEDIDO E JA PASSAVA (sem toque, travado aqui contra regressao):
// - Badges de rodape do GastronomyCard e status do ClassificadoCard
//   (-700 claro / -400 escuro sobre tinta de 10%).
// - SuspensionHistoryDialog: o texto e foreground/muted-foreground sobre
//   tinta de 5% (a borda colorida e so reforco — rotulo + icone dizem a
//   categoria); BusinessCoverageBadge fica sobre foto com overlay
//   (contexto territory-on-image), sem par fixo mensuravel.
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

const tint = (hex: string, alpha: number, bg: Rgb): Rgb =>
  hexToRgb(hex).map((v, i) => alpha * v + (1 - alpha) * bg[i]) as Rgb;

// Paleta Tailwind crua envolvida nesta onda.
const PAL: Record<string, string> = {
  "emerald-500": "10b981",
  "emerald-700": "047857",
  "emerald-400": "34d399",
  "emerald-600": "059669",
  "amber-500": "f59e0b",
  "amber-700": "b45309",
  "amber-400": "fbbf24",
  "red-500": "ef4444",
  "red-700": "b91c1c",
  "red-400": "f87171",
  "red-600": "dc2626",
  "red-50": "fef2f2",
  "red-950": "450a0a",
  "orange-500": "f97316",
  "orange-600": "ea580c",
  "blue-500": "3b82f6",
  "violet-500": "8b5cf6",
};

describe("tint badges onda 4 — admin/gastronomia/classificados (WCAG AA)", () => {
  const css = readFileSync("src/index.css", "utf8");
  const dark = blockVars(css, ":root");
  const light = new Map([...dark, ...blockVars(css, ".light")]);
  const cardDark = hslToRgb(resolve(dark, "--card"));
  const cardLight = hslToRgb(resolve(light, "--card"));

  it("documenta as falhas medidas dos pares antigos", () => {
    // -700 sem variante dark, sobre tinta de 10% no tema escuro.
    expect(
      contrastRgb(hexToRgb(PAL["amber-700"]), tint(PAL["amber-500"], 0.1, cardDark)),
    ).toBeLessThan(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["emerald-700"]), tint(PAL["emerald-500"], 0.1, cardDark)),
    ).toBeLessThan(4.5);
    // Branco sobre os selos solidos crus da foto.
    expect(contrastRgb([1, 1, 1], hexToRgb(PAL["emerald-500"]))).toBeLessThan(4.5);
    expect(contrastRgb([1, 1, 1], hexToRgb(PAL["amber-500"]))).toBeLessThan(4.5);
    expect(contrastRgb([1, 1, 1], hexToRgb(PAL["red-500"]))).toBeLessThan(4.5);
    // Textos soltos do GastronomyCard sobre --card.
    expect(contrastRgb(hexToRgb(PAL["emerald-600"]), cardLight)).toBeLessThan(4.5);
    expect(contrastRgb(hexToRgb(PAL["red-500"]), cardLight)).toBeLessThan(4.5);
    expect(contrastRgb(hexToRgb(PAL["red-500"]), cardDark)).toBeLessThan(4.5);
    // Numero grande laranja no claro: nem o minimo de texto grande (3:1).
    expect(contrastRgb(hexToRgb(PAL["orange-500"]), cardLight)).toBeLessThan(3);
    // "Expira" text-red-600 nos dois fundos do aviso.
    expect(contrastRgb(hexToRgb(PAL["red-600"]), hexToRgb(PAL["red-50"]))).toBeLessThan(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["red-600"]), tint(PAL["red-950"], 0.2, cardDark)),
    ).toBeLessThan(4.5);
  });

  it("par -700/-400 sobre tinta de 10% e sobre --card fecha 4.5:1 nos dois temas", () => {
    for (const name of ["emerald", "amber", "red"] as const) {
      const tintLight = tint(PAL[`${name}-500`], 0.1, cardLight);
      const tintDark = tint(PAL[`${name}-500`], 0.1, cardDark);
      expect(contrastRgb(hexToRgb(PAL[`${name}-700`]), tintLight), `${name} claro`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRgb(hexToRgb(PAL[`${name}-400`]), tintDark), `${name} escuro`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRgb(hexToRgb(PAL[`${name}-700`]), cardLight), `${name} solto claro`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRgb(hexToRgb(PAL[`${name}-400`]), cardDark), `${name} solto escuro`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("pares solidos dos selos da foto fecham 4.5:1 nos dois temas", () => {
    for (const [theme, vars] of [["escuro", dark], ["claro", light]] as const) {
      for (const name of ["success", "warning", "destructive"] as const) {
        const ratio = contrastHsl(resolve(vars, `--${name}`), resolve(vars, `--${name}-foreground`));
        expect(ratio, `${theme} ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("DriverCancellationMetrics: numero laranja (texto grande >= 3:1) e 'Expira' (>= 4.5:1)", () => {
    expect(contrastRgb(hexToRgb(PAL["orange-600"]), cardLight)).toBeGreaterThanOrEqual(3);
    expect(contrastRgb(hexToRgb(PAL["orange-500"]), cardDark)).toBeGreaterThanOrEqual(3);
    // Demais numeros grandes ja passavam no minimo de texto grande.
    for (const name of ["blue-500", "red-500", "violet-500"] as const) {
      expect(contrastRgb(hexToRgb(PAL[name]), cardLight), `${name} claro`).toBeGreaterThanOrEqual(3);
      expect(contrastRgb(hexToRgb(PAL[name]), cardDark), `${name} escuro`).toBeGreaterThanOrEqual(3);
    }
    expect(contrastRgb(hexToRgb(PAL["red-700"]), hexToRgb(PAL["red-50"]))).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["red-400"]), tint(PAL["red-950"], 0.2, cardDark)),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("SuspensionHistoryDialog: texto sobre tinta de 5% fecha 4.5:1 nos dois temas", () => {
    for (const [vars, card] of [[dark, cardDark], [light, cardLight]] as const) {
      for (const tinta of ["emerald-500", "red-500"] as const) {
        const bg = tint(PAL[tinta], 0.05, card);
        expect(contrastRgb(hslToRgb(resolve(vars, "--foreground")), bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRgb(hslToRgb(resolve(vars, "--muted-foreground")), bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("nenhum par falho resta nos arquivos corrigidos", () => {
    const gastro = readFileSync("src/modules/business/gastronomy/components/GastronomyCard.tsx", "utf8");
    expect(gastro).not.toContain("bg-emerald-500/90");
    expect(gastro).not.toContain("bg-amber-500/90");
    expect(gastro).not.toContain("bg-red-500/90");
    expect(gastro).not.toContain("text-emerald-600");
    expect(gastro).toContain("bg-success text-success-foreground");
    expect(gastro).toContain("bg-warning text-warning-foreground");
    expect(gastro).toContain("bg-destructive text-destructive-foreground");
    expect(gastro).toContain("text-red-700 dark:text-red-400");

    const menu = readFileSync("src/modules/business/gastronomy/components/MenuItemCard.tsx", "utf8");
    expect(menu).toContain("text-amber-700 dark:text-amber-400");

    const review = readFileSync("src/modules/business/gastronomy/components/ReviewCard.tsx", "utf8");
    expect(review).toContain("text-emerald-700 dark:text-emerald-400");

    const metrics = readFileSync("src/core/admin/components/DriverCancellationMetrics.tsx", "utf8");
    expect(metrics).not.toContain("text-red-600");
    expect(metrics).toContain("text-orange-600 dark:text-orange-500");
    expect(metrics).toContain("text-red-700 dark:text-red-400");

    const panel = readFileSync("src/modules/business/gastronomy/components/orders/OrderPublicReviewPanel.tsx", "utf8");
    expect(panel).toContain("dark:bg-amber-950/20");
    expect(panel).toContain("dark:bg-card");

    // Classificados ja passava: trava anti-regressao do par -700/-400.
    const classificado = readFileSync("src/modules/classifieds/components/ClassificadoCard.tsx", "utf8");
    expect(classificado).toContain("text-emerald-700 dark:text-emerald-400");
    expect(classificado).toContain("text-amber-700 dark:text-amber-400");
  });
});
