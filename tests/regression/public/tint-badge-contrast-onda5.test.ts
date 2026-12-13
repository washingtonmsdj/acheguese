import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POST_TYPE_CONFIG } from "../../../src/shared/constants/postTypeConfig";
import { CIVIC_PROBLEM_TYPES } from "../../../src/shared/constants/civicProblemTypes";
import {
  STATUS_CONFIG,
  URGENCY_CONFIG,
} from "../../../src/shared/constants/statusConfig";

// Onda 5 — tint badges de comunidade e mobilidade, medidos par a par
// sobre o fundo real de cada selo:
//
// FALHAVA e foi corrigido:
// - PostBadges (POST_TYPE_CONFIG): o card de post tem fundo escuro fixo
//   (#10191d) e o selo usa a tinta de 20% da propria cor. Os tons -500 de
//   discussao/post (azul), enquete (violeta), alerta (vermelho) e evento
//   (rosa) ficavam em 3.39–4.04:1. Viraram os equivalentes -400
//   (4.72–4.96:1), com o bgColor acompanhando o mesmo tom.
// - Selos civic/status/urgency (PostContent, tinta hex "20" = 12,5% sobre
//   o mesmo card): civic buraco/esgoto (vermelho/azul -500), arvore
//   (esmeralda -600) e outro (cinza -500), status in_progress/rejected e
//   urgency low/critical ficavam em 3.26–4.24:1. Viraram -400
//   (5.44–7.32:1).
// - IssueCard "rejeitado": text-gray-500 sobre bg-gray-100 = 4.39:1 no
//   claro (o escuro ja passava). Virou text-gray-600 (6.87:1).
// - IssueFeedSection: titulo e botao "Reportar" em text-amber-600 sobre
//   o fundo claro = 3.07:1 (o dark:text-amber-400 ja passava, 10.72:1).
//   Viraram text-amber-700 (4.83:1), mesmo par do contador da secao.
// - GruposPage (design escuro fixo): contador "visiveis" em
//   text-white/40 = 3.81:1. Virou text-white/55 (6.01:1).
// - Layouts de mobilidade: aviso text-destructive sobre
//   bg-destructive/10 no tema escuro = 4.35:1 (no claro o token fecha
//   5.14:1). Ganhou dark:text-red-400 (5.94:1 sobre a tinta).
// - Layouts de mobilidade: alertas ambar em text-amber-700 sobre
//   bg-amber-500/10 ficam sobre --background (#FAFBF7), nao sobre o card
//   branco — nesse fundo o par fecha 4.49:1, abaixo do AA por 0.01 (no
//   card branco fecha 4.65:1, por isso o mesmo par passa nos cards).
//   Viraram text-amber-800 no claro (6.34:1); o dark:text-amber-400 ja
//   passava (9.09:1).
// - AchadoPerdidoDetailPage: dica em text-blue-500 (12px) sobre
//   bg-blue-500/10 = 3.29:1 (claro) / 3.74:1 (escuro). Virou
//   text-blue-700 dark:text-blue-300 (5.99 / 7.64:1).
//
// MEDIDO E JA PASSAVA (sem toque, travado aqui contra regressao):
// - PostBadges recomendacao/pergunta/achados/zeladoria/favor (5.01–6.00).
// - Opportunity/reach/tags do PostCard (pior caso 5.45:1).
// - IssueCard demais status e categoria (4.51–10.77:1) e o contador da
//   IssueFeedSection (4.51 / 10.70:1).
// - GruposPage: selo do hero e chips teal (11.23–11.72:1), chip inativo
//   branco/55 (5.76:1), rotulos branco/60–/90 (7.16–12.54:1).
// - Destrutivo dos layouts de mobilidade no tema claro (5.14:1).
//
// FORA DE PROPOSITO (declarado): os tokens --category-* usados como
// texto sobre a propria tinta (CommunityOverviewSurface, BuscaPage,
// DriverNotifications, RideTrackingMap) falham em varios pares dos dois
// temas (1.84–4.35:1 nos falhos), mas o mesmo token e fundo solido com
// -foreground em outros lugares — clarear/escurecer o token quebra o
// par solido. E cluster proprio: pede token de texto por tema, nao
// ajuste pontual (ver relatorio da onda).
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

const tint = (hex: string, alpha: number, bg: Rgb): Rgb =>
  hexToRgb(hex).map((v, i) => alpha * v + (1 - alpha) * bg[i]) as Rgb;

const over = (fg: Rgb, alpha: number, bg: Rgb): Rgb =>
  fg.map((v, i) => alpha * v + (1 - alpha) * bg[i]) as Rgb;

// Paleta Tailwind crua envolvida nesta onda.
const PAL: Record<string, string> = {
  "blue-500": "3b82f6",
  "blue-700": "1d4ed8",
  "blue-300": "93c5fd",
  "blue-100": "dbeafe",
  "blue-900": "1e3a8a",
  "violet-500": "8b5cf6",
  "red-500": "ef4444",
  "red-400": "f87171",
  "pink-500": "ec4899",
  "emerald-600": "059669",
  "gray-500": "6b7280",
  "gray-600": "4b5563",
  "gray-100": "f3f4f6",
  "gray-400": "9ca3af",
  "gray-800": "1f2937",
  "amber-600": "d97706",
  "amber-700": "b45309",
  "amber-800": "92400e",
  "amber-400": "fbbf24",
  "amber-500": "f59e0b",
  "amber-100": "fef3c7",
  "amber-300": "fcd34d",
  "amber-900": "78350f",
  "yellow-100": "fef9c3",
  "yellow-700": "a16207",
  "yellow-300": "fde047",
  "yellow-900": "713f12",
  "orange-100": "ffedd5",
  "orange-700": "c2410c",
  "orange-300": "fdba74",
  "orange-900": "7c2d12",
  "green-100": "dcfce7",
  "green-700": "15803d",
  "green-300": "86efac",
  "green-900": "14532d",
  "teal-100": "ccfbf1",
  "teal-200": "99f6e4",
  "teal-400": "2dd4bf",
};

// Fundo escuro fixo do UnifiedPostCard (bg-[#10191d] nos dois temas).
const POST_CARD = hexToRgb("10191d");
// Painel dos grupos: pagina #0b1417 com painel bg-white/[0.035].
const GRUPOS_PAINEL = tint("ffffff", 0.035, hexToRgb("0b1417"));
const GRUPOS_HERO = hexToRgb("0f191d");

describe("tint badges onda 5 — comunidade/mobilidade (WCAG AA)", () => {
  const css = readFileSync("src/index.css", "utf8");
  const dark = blockVars(css, ":root");
  const light = new Map([...dark, ...blockVars(css, ".light")]);
  const cardDark = hslToRgb(resolve(dark, "--card"));
  const cardLight = hslToRgb(resolve(light, "--card"));
  const bgDark = hslToRgb(resolve(dark, "--background"));
  const bgLight = hslToRgb(resolve(light, "--background"));

  it("documenta as falhas medidas dos pares antigos", () => {
    // PostBadges: tons -500 sobre a tinta de 20% no card escuro fixo.
    for (const hex of ["3b82f6", "8b5cf6", "ef4444", "ec4899"]) {
      expect(
        contrastRgb(hexToRgb(hex), tint(hex, 0.2, POST_CARD)),
        hex,
      ).toBeLessThan(4.5);
    }
    // Selos civic/status/urgency: tinta de 12,5% (hex "20") no mesmo card.
    for (const hex of ["ef4444", "059669", "3b82f6", "6b7280"]) {
      expect(
        contrastRgb(hexToRgb(hex), tint(hex, 0x20 / 255, POST_CARD)),
        hex,
      ).toBeLessThan(4.5);
    }
    // IssueCard rejeitado no claro.
    expect(
      contrastRgb(hexToRgb(PAL["gray-500"]), hexToRgb(PAL["gray-100"])),
    ).toBeLessThan(4.5);
    // IssueFeedSection: ambar-600 sobre o fundo claro.
    expect(contrastRgb(hexToRgb(PAL["amber-600"]), bgLight)).toBeLessThan(4.5);
    // GruposPage: contador branco/40 sobre o painel.
    expect(
      contrastRgb(tint("ffffff", 0.4, GRUPOS_PAINEL), GRUPOS_PAINEL),
    ).toBeLessThan(4.5);
    // Mobilidade: destrutivo do tema escuro sobre a propria tinta de 10%.
    const destDark = hslToRgb(resolve(dark, "--destructive"));
    expect(
      contrastRgb(destDark, over(destDark, 0.1, bgDark)),
    ).toBeLessThan(4.5);
    // Mobilidade: ambar-700 sobre a tinta de 10% no fundo claro do app
    // (sobre o card branco o mesmo par fecha 4.65:1 e passa).
    expect(
      contrastRgb(hexToRgb(PAL["amber-700"]), tint(PAL["amber-500"], 0.1, bgLight)),
    ).toBeLessThan(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["amber-700"]), tint(PAL["amber-500"], 0.1, cardLight)),
    ).toBeGreaterThanOrEqual(4.5);
    // AchadoPerdido: azul-500 sobre a tinta de 10% nos dois temas.
    expect(
      contrastRgb(hexToRgb(PAL["blue-500"]), tint(PAL["blue-500"], 0.1, cardLight)),
    ).toBeLessThan(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["blue-500"]), tint(PAL["blue-500"], 0.1, cardDark)),
    ).toBeLessThan(4.5);
  });

  it("POST_TYPE_CONFIG real fecha 4.5:1 sobre a tinta do proprio bgColor", () => {
    for (const [key, cfg] of Object.entries(POST_TYPE_CONFIG)) {
      const m = cfg.bgColor.match(
        /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/,
      );
      expect(m, `${key} bgColor`).not.toBeNull();
      const bg: Rgb = [
        Number(m![1]) / 255,
        Number(m![2]) / 255,
        Number(m![3]) / 255,
      ].map((v, i) => Number(m![4]) * v + (1 - Number(m![4])) * POST_CARD[i]) as Rgb;
      const fg = hexToRgb(cfg.color.replace("#", ""));
      expect(contrastRgb(fg, bg), key).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("CIVIC/STATUS/URGENCY reais fecham 4.5:1 sobre a tinta de 12,5%", () => {
    const all = {
      ...CIVIC_PROBLEM_TYPES,
      ...STATUS_CONFIG,
      ...URGENCY_CONFIG,
    };
    for (const [key, cfg] of Object.entries(all)) {
      const hex = cfg.color.replace("#", "");
      expect(
        contrastRgb(hexToRgb(hex), tint(hex, 0x20 / 255, POST_CARD)),
        key,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("IssueCard: todos os status fecham 4.5:1 nos dois temas", () => {
    const claros: Array<[string, string]> = [
      ["blue-700", "blue-100"],
      ["yellow-700", "yellow-100"],
      ["orange-700", "orange-100"],
      ["green-700", "green-100"],
      ["gray-600", "gray-100"],
    ];
    for (const [t, b] of claros) {
      expect(
        contrastRgb(hexToRgb(PAL[t]), hexToRgb(PAL[b])),
        `${t}/${b}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    const escuros: Array<[string, string]> = [
      ["blue-300", "blue-900"],
      ["yellow-300", "yellow-900"],
      ["orange-300", "orange-900"],
      ["green-300", "green-900"],
    ];
    for (const [t, b] of escuros) {
      expect(
        contrastRgb(hexToRgb(PAL[t]), tint(PAL[b], 0.3, cardDark)),
        `${t}/${b}`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrastRgb(hexToRgb(PAL["gray-400"]), hexToRgb(PAL["gray-800"])),
    ).toBeGreaterThanOrEqual(4.5);
    // Categoria (badge outline, texto sobre o card).
    expect(contrastRgb(hexToRgb(PAL["amber-700"]), cardLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRgb(hexToRgb(PAL["amber-300"]), cardDark)).toBeGreaterThanOrEqual(4.5);

    const card = readFileSync(
      "src/core/community-issues/components/IssueCard.tsx",
      "utf8",
    );
    expect(card).toContain("text-gray-600");
    expect(card).not.toContain("text-gray-500");
  });

  it("IssueFeedSection: titulo/reportar em ambar-700 e contador travado", () => {
    expect(contrastRgb(hexToRgb(PAL["amber-700"]), bgLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRgb(hexToRgb(PAL["amber-400"]), bgDark)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["amber-700"]), hexToRgb(PAL["amber-100"])),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["amber-300"]), tint(PAL["amber-900"], 0.3, bgDark)),
    ).toBeGreaterThanOrEqual(4.5);

    const section = readFileSync(
      "src/core/community-issues/components/IssueFeedSection.tsx",
      "utf8",
    );
    expect(section).not.toContain("text-amber-600");
    expect(section).toContain("text-amber-700 dark:text-amber-400");
  });

  it("GruposPage: selos e chips do design escuro fixo fecham 4.5:1", () => {
    expect(
      contrastRgb(hexToRgb(PAL["teal-200"]), tint(PAL["teal-400"], 0.1, GRUPOS_HERO)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["teal-100"]), tint(PAL["teal-400"], 0.15, GRUPOS_PAINEL)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(tint("ffffff", 0.55, GRUPOS_PAINEL), GRUPOS_PAINEL),
    ).toBeGreaterThanOrEqual(4.5);

    const page = readFileSync(
      "src/core/community-groups/pages/GruposPage.tsx",
      "utf8",
    );
    expect(page).not.toContain("text-white/40");
    expect(page).toContain("text-white/55");
  });

  it("Mobilidade: alertas dos layouts fecham 4.5:1 nos dois temas", () => {
    // Ambar (gpsError / entregas): -800 claro (o -700 fica em 4.49:1
    // sobre --background), -400 escuro, tinta de 10%.
    expect(
      contrastRgb(hexToRgb(PAL["amber-800"]), tint(PAL["amber-500"], 0.1, bgLight)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["amber-400"]), tint(PAL["amber-500"], 0.1, bgDark)),
    ).toBeGreaterThanOrEqual(4.5);
    // Destrutivo no claro segue o token; no escuro, red-400 sobre a tinta.
    const destLight = hslToRgb(resolve(light, "--destructive"));
    expect(
      contrastRgb(destLight, over(destLight, 0.1, bgLight)),
    ).toBeGreaterThanOrEqual(4.5);
    const destDark = hslToRgb(resolve(dark, "--destructive"));
    expect(
      contrastRgb(hexToRgb(PAL["red-400"]), over(destDark, 0.1, bgDark)),
    ).toBeGreaterThanOrEqual(4.5);

    const availability = readFileSync(
      "src/core/mobility/components/driver/DriverAvailabilityLayout.tsx",
      "utf8",
    );
    expect(availability).toContain("text-destructive dark:text-red-400");
    expect(availability).toContain("text-amber-800 dark:text-amber-400");

    const deliveries = readFileSync(
      "src/core/mobility/components/driver/DriverDeliveriesLayout.tsx",
      "utf8",
    );
    expect(deliveries).toContain("text-amber-800 dark:text-amber-400");
  });

  it("AchadoPerdido: dica em azul-700/-300 fecha 4.5:1 nos dois temas", () => {
    expect(
      contrastRgb(hexToRgb(PAL["blue-700"]), tint(PAL["blue-500"], 0.1, cardLight)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb(PAL["blue-300"]), tint(PAL["blue-500"], 0.1, cardDark)),
    ).toBeGreaterThanOrEqual(4.5);

    const page = readFileSync(
      "src/core/community-lost-found/pages/AchadoPerdidoDetailPage.tsx",
      "utf8",
    );
    expect(page).toContain("text-blue-700 dark:text-blue-300");
    expect(page).not.toContain("text-blue-500");
  });

  it("PostCard: opportunity/reach/tags ja passavam e seguem >= 4.5:1", () => {
    const oppBg = tint("10b981", 0.08, POST_CARD);
    expect(
      contrastRgb(tint("d1fae5", 0.7, oppBg), oppBg),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb("9ca3af"), tint("9ca3af", 0.15, POST_CARD)),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRgb(hexToRgb("d1d5db"), tint("1f2937", 0.5, POST_CARD)),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
