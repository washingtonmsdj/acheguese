import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BASE = "src/modules/business/gastronomy";
const REVIEW_CARD = `${BASE}/components/ReviewCard.tsx`;
const ITEM_FORM_FIELDS = `${BASE}/components/menu/ItemFormFields.tsx`;
const CHECKOUT_SURFACE = `${BASE}/pages/GastronomyCheckoutSurface.tsx`;
const TRACKING_SURFACE = `${BASE}/pages/OrderTrackingSurface.tsx`;

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/** Lê a tag de abertura a partir de "<", respeitando aspas e chaves. */
const parseOpenTag = (source: string, start: number): { tag: string; end: number } | null => {
  let depth = 0;
  let quote: string | null = null;
  for (let j = start; j < source.length; j += 1) {
    const c = source[j];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") {
      quote = c;
    } else if (c === "{") {
      depth += 1;
    } else if (c === "}") {
      depth -= 1;
    } else if (c === ">" && depth === 0) {
      return { tag: source.slice(start, j + 1), end: j + 1 };
    }
  }
  return null;
};

const findOpenTags = (source: string, tagName: string): string[] => {
  const tags: string[] = [];
  const openRe = new RegExp(`<${tagName}(?=[\\s/>])`, "g");
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(source)) !== null) {
    const open = parseOpenTag(source, match.index);
    if (open) tags.push(open.tag);
  }
  return tags;
};

const hasAltAttribute = (tag: string): boolean => /\balt\s*=/.test(tag);
const hasEmptyAlt = (tag: string): boolean => /\balt\s*=\s*""/.test(tag) || /\balt\s*=\s*{""}/.test(tag);

/**
 * Onda 15 — imagens e `alt`:
 * - Nenhum <img>/<AvatarImage> do módulo pode nascer SEM o atributo alt
 *   (o <img> renderizado sem alt é violação direta de acessibilidade).
 * - alt="" só é aceito nos pontos auditados um a um, onde a imagem é
 *   decorativa de verdade: miniatura/logo/avatar SEMPRE ao lado do nome
 *   em texto (checkout: logo da loja e fotos dos itens ao lado do nome do
 *   item; tracking: avatar do entregador e foto da loja ao lado do nome;
 *   ReviewCard: avatar do avaliador ao lado do nome dele).
 *   Qualquer alt="" novo fora dessa lista quebra aqui e exige auditoria.
 */
const AUDITED_EMPTY_ALT: Record<string, number> = {
  [REVIEW_CARD]: 1,
  [CHECKOUT_SURFACE]: 6,
  [TRACKING_SURFACE]: 3,
};

describe("gastronomia onda 15 — imagens e alt", () => {
  it("todo <img> e <AvatarImage> do módulo tem o atributo alt", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      const source = readFileSync(file, "utf8");
      const rel = file.slice(file.indexOf("src/"));
      for (const tag of [...findOpenTags(source, "img"), ...findOpenTags(source, "AvatarImage")]) {
        if (!hasAltAttribute(tag)) offenders.push(`${rel}: ${tag.slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("alt vazio só nos pontos decorativos auditados (nome em texto ao lado)", () => {
    const counts: Record<string, number> = {};
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      const source = readFileSync(file, "utf8");
      const rel = file.slice(file.indexOf("src/"));
      const empty = [...findOpenTags(source, "img"), ...findOpenTags(source, "AvatarImage")].filter(
        hasEmptyAlt,
      ).length;
      if (empty > 0) counts[rel] = empty;
    }
    expect(counts).toEqual(AUDITED_EMPTY_ALT);
  });

  it("avatar do avaliador no ReviewCard é decorativo explícito (nome ao lado)", () => {
    const tags = findOpenTags(read(REVIEW_CARD), "AvatarImage");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toContain('alt=""');
  });

  it("pré-visualização da imagem do item tem alt em português", () => {
    const source = read(ITEM_FORM_FIELDS);
    expect(source).toContain('alt="Pré-visualização da imagem do item"');
    expect(source).not.toContain("Preview da imagem");
  });

  it("nenhum alt do módulo usa texto em inglês", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(resolve(process.cwd(), BASE))) {
      const source = readFileSync(file, "utf8");
      const rel = file.slice(file.indexOf("src/"));
      for (const tag of [...findOpenTags(source, "img"), ...findOpenTags(source, "AvatarImage")]) {
        const altLiteral = tag.match(/\balt\s*=\s*"([^"]*)"/)?.[1];
        if (altLiteral && /\b(Preview|Image|Photo|Picture)\b/.test(altLiteral)) {
          offenders.push(`${rel}: ${altLiteral}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
