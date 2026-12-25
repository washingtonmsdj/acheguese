import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Uma regra por linha, sem espaço sobrando: o teste não depende da formatação. */
const flatten = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\s+/g, " ")
    .replace(/ ?([{};,]) ?/g, "$1")
    .replace(/: /g, ":")
    .replace(/;\}/g, "}")
    .replace(/\}/g, "}\n")
    .trim()
    .replace(/^/, "\n");

const base = flatten("src/index.css");
const subjectsCss = flatten("src/styles/subjects.css");
const mural = flatten("src/core/community-feed/styles/communityIdentity.css");

type Hsl = [number, number, number];

function parse(value: string): Hsl {
  const [h, s, l] = value.split(" ").map((part) => Number.parseFloat(part));
  return [h, s / 100, l / 100];
}

function luminance([h, s, l]: Hsl): number {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c =
      l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function contrast(a: Hsl, b: Hsl): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const escape = (text: string) => text.replace(/[.()[\]]/g, "\\$&");

/** Cores de um tema. O claro herda do escuro o que não redefine. */
function tokens(selector: ":root" | ".light"): Map<string, string> {
  const found = new Map<string, string>();
  const rule = new RegExp(`(?:^|\\{)${escape(selector)}\\{([^}]*)\\}`, "gm");
  for (const [, body] of base.matchAll(rule)) {
    for (const entry of body.split(";")) {
      const cut = entry.indexOf(":");
      if (entry.startsWith("--")) {
        found.set(entry.slice(0, cut), entry.slice(cut + 1));
      }
    }
  }
  return found;
}

function resolveToken(theme: Map<string, string>, name: string): Hsl {
  const value = theme.get(name);
  if (!value) throw new Error(`token ausente: ${name}`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolveToken(theme, reference[1]) : parse(value);
}

const PAIRS = [
  ["--foreground", "--background"],
  ["--foreground", "--card"],
  ["--foreground", "--muted"],
  ["--muted-foreground", "--background"],
  ["--muted-foreground", "--muted"],
  ["--primary", "--card"],
  ["--primary-foreground", "--primary"],
  ["--accent-foreground", "--accent"],
  ["--territory-ink", "--territory-raised"],
  ["--territory-muted", "--territory-raised"],
  ["--territory-brand", "--territory-surface"],
  ["--on-brand", "--territory-brand"],
] as const;

describe("cores do Achegue-se", () => {
  for (const [theme, prefix] of [
    ["claro", ""],
    ["escuro", "html:not(.light) "],
  ] as const) {
    const dark = tokens(":root");
    const scope =
      theme === "claro" ? new Map([...dark, ...tokens(".light")]) : dark;
    const get = (name: string) => resolveToken(scope, name);

    it(`textos fecham 4,5:1 no tema ${theme}`, () => {
      for (const [text, surface] of PAIRS) {
        expect(
          contrast(get(text), get(surface)),
          `${text} sobre ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`cada assunto fecha 4,5:1 em texto, faixa e botão no tema ${theme}`, () => {
      const ground = new RegExp(
        `^${escape(prefix)}\\.community-subject,[^{]*\\{([^}]*)\\}`,
        "m",
      ).exec(subjectsCss)?.[1];
      const on = /--type-on:([^;}]+)/.exec(ground ?? "")?.[1] ?? "";
      const subjects = [
        ...subjectsCss.matchAll(
          new RegExp(
            `^${escape(prefix)}\\[data-subject="([a-z_]+)"\\],[^{]*\\{--type:([^;]+);--type-soft:([^}]+)\\}`,
            "gm",
          ),
        ),
      ];
      expect(subjects.map(([, id]) => id).sort()).toEqual(
        [
          "achados",
          "alerta",
          "civic_report",
          "desapego",
          "enquete",
          "evento",
          "favor",
          "pergunta",
          "recomendacao",
        ].sort(),
      );
      for (const [, id, type, soft] of subjects) {
        for (const [name, surface] of [
          ["fundo", get("--background")],
          ["cartão", get("--card")],
          ["faixa", parse(soft)],
          ["botão", parse(on)],
        ] as const) {
          expect(
            contrast(parse(type), surface),
            `${id} com ${name}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
        expect(
          contrast(get("--foreground"), parse(soft)),
          `texto na faixa de ${id}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe("iniciais de quem não tem foto", () => {
  it("fecham 4,5:1 nos quatro tons dos dois temas", () => {
    const lines = mural
      .split("\n")
      .filter((line) => line.includes(".community-avatar"));
    expect(lines).toHaveLength(8);
    for (const line of lines) {
      const surface = /--av:([^;}]+)/.exec(line)?.[1] ?? "";
      const ink = /--av-ink:([^;}]+)/.exec(line)?.[1] ?? "";
      expect(contrast(parse(ink), parse(surface)), line).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });
});
