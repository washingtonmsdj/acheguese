import { describe, expect, it } from "vitest";

import type { UnifiedPost } from "@/shared/types/posts";

import { rebalanceTerritorialMix } from "./territorialFeedEngine";

function post(id: string, content: string): UnifiedPost {
  return {
    id,
    type: "discussao",
    author_profile_id: "autor-1",
    author_name: "Vizinha",
    content,
    likes_count: 0,
    comments_count: 0,
    created_at: "2026-12-18T10:00:00.000Z",
  } as UnifiedPost;
}

/**
 * Sequência em que a detecção de oportunidade é observável: com 3 posts de
 * oportunidade seguidos, o terceiro é segurado e entra depois do primeiro
 * post comum (mistura); sem detecção, a ordem passa intacta.
 */
function sequence(opportunityContent: string): UnifiedPost[] {
  return [
    post("o1", opportunityContent),
    post("o2", opportunityContent),
    post("o3", opportunityContent),
    post("n1", "Bom dia, bairro!"),
    post("n2", "Alguém viu a feira hoje?"),
    post("n3", "Mutirão no sábado de manhã."),
  ];
}

const ids = (posts: UnifiedPost[]) => posts.map((item) => item.id);

describe("territorialFeedEngine: detecção de oportunidade (onda 349B)", () => {
  it("frase 'procuro trabalho' é oportunidade (padrão multi-palavra)", () => {
    expect(ids(rebalanceTerritorialMix(sequence("Procuro trabalho de limpeza")))).toEqual([
      "o1",
      "o2",
      "n1",
      "o3",
      "n2",
      "n3",
    ]);
  });

  it("frase 'ofereço trabalho' com acento e pontuação é oportunidade", () => {
    expect(
      ids(rebalanceTerritorialMix(sequence("Ofereço trabalho, faço reparos!"))),
    ).toEqual(["o1", "o2", "n1", "o3", "n2", "n3"]);
  });

  it("'diariamente' não é 'diária': post comum não é rebaixado na mistura", () => {
    expect(
      ids(rebalanceTerritorialMix(sequence("Passo diariamente pela praça"))),
    ).toEqual(["o1", "o2", "o3", "n1", "n2", "n3"]);
  });

  it("plural e hashtag seguem oportunidade", () => {
    expect(
      ids(rebalanceTerritorialMix(sequence("Oportunidades no bairro #freela"))),
    ).toEqual(["o1", "o2", "n1", "o3", "n2", "n3"]);
  });
});
