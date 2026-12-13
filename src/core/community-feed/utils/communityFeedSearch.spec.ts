import { describe, expect, it } from "vitest";

import {
  buildPostSearchText,
  filterPostsBySearchText,
  normalizeFeedSearchText,
  type CommunityFeedSearchablePost,
} from "./communityFeedSearch";

const posts: CommunityFeedSearchablePost[] = [
  {
    content: "Alguém indica uma boa padaria no bairro?",
    author_name: "Maria Conceição",
    location: { name: "Nordeste de Amaralina" },
    tags: ["indicação"],
  },
  {
    content: "Falta de água na rua principal desde cedo",
    description: "Alerta de abastecimento",
    author_name: "João Pedro",
    location: "Santa Cruz",
    tags: ["alerta", "água"],
  },
  {
    content: "Aula de reforço de matemática para crianças",
    author_name: "Professora Lúcia",
    location: { name: "Vale das Pedrinhas" },
    tags: [],
  },
];

describe("normalizeFeedSearchText", () => {
  it("remove acentos, caixa e espaços extras", () => {
    expect(normalizeFeedSearchText("  Água   CONCEIÇÃO ")).toBe(
      "agua conceicao",
    );
  });

  it("trata nulo e vazio como texto vazio", () => {
    expect(normalizeFeedSearchText(null)).toBe("");
    expect(normalizeFeedSearchText(undefined)).toBe("");
    expect(normalizeFeedSearchText("   ")).toBe("");
  });
});

describe("filterPostsBySearchText", () => {
  it("busca sem acento encontra conteúdo acentuado", () => {
    const result = filterPostsBySearchText(posts, "agua");
    expect(result).toHaveLength(1);
    expect(result[0]?.author_name).toBe("João Pedro");
  });

  it("multi-termo exige todos os termos (autor + conteúdo)", () => {
    expect(filterPostsBySearchText(posts, "maria padaria")).toHaveLength(1);
    expect(filterPostsBySearchText(posts, "maria agua")).toHaveLength(0);
  });

  it("casa tag e nome do local sem acento", () => {
    expect(filterPostsBySearchText(posts, "indicacao")).toHaveLength(1);
    expect(filterPostsBySearchText(posts, "pedrinhas")).toHaveLength(1);
    expect(filterPostsBySearchText(posts, "santa cruz")).toHaveLength(1);
  });

  it("busca vazia devolve todos os posts sem mutar a entrada", () => {
    const result = filterPostsBySearchText(posts, "  ");
    expect(result).toHaveLength(3);
    expect(result).not.toBe(posts);
  });

  it("termo inexistente devolve vazio (estado honesto)", () => {
    expect(filterPostsBySearchText(posts, "helicoptero")).toHaveLength(0);
  });
});

describe("buildPostSearchText", () => {
  it("junta conteúdo, autor, local e tags normalizados", () => {
    expect(buildPostSearchText(posts[0]!)).toContain("conceicao");
    expect(buildPostSearchText(posts[0]!)).toContain("nordeste de amaralina");
    expect(buildPostSearchText(posts[1]!)).toContain("abastecimento");
  });
});
