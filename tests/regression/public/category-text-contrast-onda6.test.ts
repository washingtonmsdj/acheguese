import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Onda 6 — tokens de TEXTO por categoria (--category-<nome>-text).
//
// FALHAVA (medido na onda 5 e reconfirmado aqui): o token --category-<nome>
// puro usado como cor de texto sobre a propria tinta (bg-category/12–15)
// ou sobre o fundo ficava abaixo do WCAG AA 4.5:1 em varios pares dos
// dois temas — no claro, classified 2.07:1 e question 1.84:1 (pior caso
// sistematico sobre fundo+card+tinta: 1.73:1); no escuro, mobility
// 2.76:1, poll 2.91:1, discussion 3.52:1. Clarear/escurecer o token base
// NAO era a correcao: o mesmo token e fundo solido com
// --category-<nome>-foreground em badges/chips solidos.
//
// CORRECAO (desenho de token, nao ajuste pontual):
// - Novo token --category-<nome>-text por categoria e por tema em
//   src/index.css, mantendo matiz e saturacao do token base e ajustando
//   so a luminosidade ate o pior caso (fundo --background, card --card e
//   tinta da propria categoria a 5/10/12/14/15% sobre os dois) fechar
//   >= 4.6:1 — margem sobre o AA. Onde o base ja passava (ex.: mobility
//   no claro, business/classified/question no escuro), o -text e igual
//   ao base: nenhum pixel muda nesses pares.
// - tailwind.config.ts expoe a chave `text` de cada categoria
//   (classe text-category-<nome>-text); o SSOT contentCategories.ts usa
//   o -text em `chip` e `text` (badge solido segue base + -foreground).
// - Todos os usos text-category-<nome> do app migraram para
//   text-category-<nome>-text (86 ocorrencias em 20 arquivos:
//   BuscaPage, CommunityOverviewSurface, RideTrackingMap,
//   DriverNotifications, CreateGroupDialog e o cluster de mobilidade).
//
// Fora de proposito (declarado): cssVar do SSOT (SVG/graficos, nao e
// texto), bordas border-category-* e fundos bg-category-* — nao sao cor
// de texto e seguem no token base.

type Rgb = [number, number, number];

const CATEGORIES = [
  "alert",
  "event",
  "gastronomy",
  "mobility",
  "discussion",
  "business",
  "civic",
  "help",
  "classified",
  "recommendation",
  "question",
  "poll",
  "found",
  "giveaway",
  "neutral",
] as const;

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

function parseHsl(raw: string): Rgb {
  const m = raw.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  expect(m, raw).toBeTruthy();
  const h = Number(m![1]) / 360;
  const s = Number(m![2]) / 100;
  const l = Number(m![3]) / 100;
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

function luminance([r, g, b]: Rgb): number {
  const f = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function composite(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return [
    alpha * fg[0] + (1 - alpha) * bg[0],
    alpha * fg[1] + (1 - alpha) * bg[1],
    alpha * fg[2] + (1 - alpha) * bg[2],
  ];
}

const css = readFileSync("src/index.css", "utf8");
const themes = [
  { name: "escuro (:root)", vars: blockVars(css, ":root") },
  { name: "claro (.light)", vars: blockVars(css, ".light") },
] as const;

const TINT_ALPHAS = [0, 0.05, 0.1, 0.12, 0.14, 0.15];

function worstCase(
  vars: Map<string, string>,
  token: string,
  baseToken: string,
): number {
  const text = parseHsl(vars.get(token)!);
  const base = parseHsl(vars.get(baseToken)!);
  const resolveVar = (raw: string): string => {
    const ref = raw.match(/^var\((--[\w-]+)\)$/);
    if (!ref) return raw;
    // --brand-surface vive em :root e vale para os dois temas.
    return themes[0].vars.get(ref[1]) ?? vars.get(ref[1])!;
  };
  const surfaces = [
    parseHsl(resolveVar(vars.get("--background")!)),
    parseHsl(resolveVar(vars.get("--card")!)),
  ];
  let worst = Infinity;
  for (const surface of surfaces) {
    for (const alpha of TINT_ALPHAS) {
      worst = Math.min(worst, contrast(text, composite(base, surface, alpha)));
    }
  }
  return worst;
}

describe("onda 6 — token de texto por categoria", () => {
  it("todo --category-<nome>-text existe nos dois temas", () => {
    for (const { vars } of themes) {
      for (const name of CATEGORIES) {
        expect(vars.get(`--category-${name}-text`), name).toBeTruthy();
        expect(vars.get(`--category-${name}`), name).toBeTruthy();
      }
    }
  });

  it("texto de categoria fecha WCAG AA 4.5:1 no pior caso (fundo, card e tinta ate 15%)", () => {
    for (const { name: theme, vars } of themes) {
      for (const name of CATEGORIES) {
        const worst = worstCase(
          vars,
          `--category-${name}-text`,
          `--category-${name}`,
        );
        expect(worst, `${theme} ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("documenta a falha antiga: o token base puro NAO fecha AA como texto nos dois temas", () => {
    const failures: string[] = [];
    for (const { name: theme, vars } of themes) {
      for (const name of CATEGORIES) {
        if (worstCase(vars, `--category-${name}`, `--category-${name}`) < 4.5) {
          failures.push(`${theme}:${name}`);
        }
      }
    }
    // question/classified no claro e mobility/poll no escuro entre eles.
    expect(failures.length).toBeGreaterThanOrEqual(10);
    expect(failures).toContain("claro (.light):question");
    expect(failures).toContain("escuro (:root):mobility");
  });

  it("o par solido do tema claro (base + -foreground) fecha AA e segue intocado", () => {
    // No claro, branco (ou grafite em classified/question) sobre o token
    // base fecha 4.63–8.36:1 — travado contra regressao.
    // DIVIDA MEDIDA E DECLARADA (fora desta onda): no tema escuro o
    // -foreground branco sobre o token vivo fica em 2.05–4.02:1 em 12 das
    // 15 categorias (so classified/question, de foreground escuro, e
    // mobility/poll passam). Corrigir e desenho do badge solido (o design
    // system usa foreground escuro sobre fundos vivos no tema escuro —
    // --primary/--accent/--success), nao do token de texto: candidata
    // registrada para a proxima onda desta lane.
    const light = themes[1].vars;
    for (const name of CATEGORIES) {
      const base = parseHsl(light.get(`--category-${name}`)!);
      const fg = parseHsl(light.get(`--category-${name}-foreground`)!);
      expect(contrast(fg, base), `claro ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("tailwind expoe a chave text de cada categoria", () => {
    const config = readFileSync("tailwind.config.ts", "utf8");
    for (const name of CATEGORIES) {
      expect(config).toContain(`text: "hsl(var(--category-${name}-text))"`);
    }
  });

  it("SSOT contentCategories usa -text em chip e text, e o badge segue solido", () => {
    const ssot = readFileSync("src/shared/design-system/contentCategories.ts", "utf8");
    for (const name of CATEGORIES) {
      expect(ssot).toContain(`text-category-${name}-text`);
      expect(ssot).toContain(`bg-category-${name} text-category-${name}-foreground`);
    }
    expect(ssot).not.toMatch(new RegExp(`text-category-(${CATEGORIES.join("|")})["/\\s]`));
  });

  it("nenhum arquivo do app usa text-category-<nome> puro como texto", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx)$/.test(entry)) {
          const content = readFileSync(path, "utf8");
          const re = new RegExp(
            `text-category-(${CATEGORIES.join("|")})(?!-foreground|-text)(?![a-z])`,
            "g",
          );
          for (const m of content.matchAll(re)) offenders.push(`${path}: ${m[0]}`);
        }
      }
    };
    walk("src");
    expect(offenders).toEqual([]);
  });
});
