import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  filterPostsByTag,
  type CommunityFeedSearchablePost,
} from "./communityFeedSearch";

const posts: CommunityFeedSearchablePost[] = [
  { content: "Padaria boa", tags: ["indicação", "comida"] },
  { content: "Falta de água", tags: ["alerta", "água"] },
  { content: "Aula de reforço", tags: [] },
  { content: "Sem tags carregadas", tags: null },
];

const here = dirname(fileURLToPath(import.meta.url));
const readSource = (relative: string) =>
  readFileSync(join(here, relative), "utf8");

describe("filterPostsByTag (onda 308B)", () => {
  it("filtra só posts com a tag exata, sem acento/caixa/#", () => {
    expect(filterPostsByTag(posts, "INDICACAO")).toHaveLength(1);
    expect(filterPostsByTag(posts, "#Água")).toHaveLength(1);
    expect(filterPostsByTag(posts, "alerta")[0]?.content).toBe(
      "Falta de água",
    );
  });

  it("não casa substring de outra tag nem conteúdo", () => {
    expect(filterPostsByTag(posts, "indic")).toHaveLength(0);
    expect(filterPostsByTag(posts, "padaria")).toHaveLength(0);
  });

  it("tag vazia/nula devolve todos sem mutar a entrada", () => {
    expect(filterPostsByTag(posts, null)).toHaveLength(4);
    expect(filterPostsByTag(posts, "  ")).toHaveLength(4);
    expect(filterPostsByTag(posts, null)).not.toBe(posts);
  });
});

describe("fiação do filtro de tag (onda 308B)", () => {
  it("CommunityFeed aplica o filtro e oferece limpar", () => {
    const feed = readSource("../components/CommunityFeed.tsx");
    expect(feed).toContain("filterPostsByTag");
    expect(feed).toContain("tagFilter");
    expect(feed).toContain("onClearTagFilter");
  });

  it("página passa o tagFilter persistido e o limpar ao feed", () => {
    const page = readSource("../pages/ComunidadePage.tsx");
    expect(page).toContain("tagFilter={immediateFilters.tagFilter}");
    expect(page).toContain("onClearTagFilter={handleClearTagFilter}");
  });
});
