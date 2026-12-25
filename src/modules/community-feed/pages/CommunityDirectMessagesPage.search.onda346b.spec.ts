import { describe, expect, it } from "vitest";
import { matchesConversationSearch } from "./CommunityDirectMessagesPage.search";

const sebastiao = {
  name: "Sebastião Conceição",
  preview: "O orçamento da pintura ficou pronto",
};
const maria = { name: "Maria das Graças", preview: "Chego às 18h" };

describe("CommunityDirectMessagesPage.search (onda 346B)", () => {
  it("acha sem acento, multi-termo AND em qualquer ordem", () => {
    expect(matchesConversationSearch(sebastiao, "sebastiao conceicao")).toBe(true);
    expect(matchesConversationSearch(sebastiao, "conceicao sebastiao")).toBe(true);
    expect(matchesConversationSearch(sebastiao, "  SEBASTIAO   conceicao ")).toBe(true);
    expect(matchesConversationSearch(maria, "gracas")).toBe(true);
  });

  it("também casa quando a consulta traz o acento", () => {
    expect(matchesConversationSearch(sebastiao, "sebastião")).toBe(true);
    expect(matchesConversationSearch(sebastiao, "orçamento")).toBe(true);
  });

  it("multi-termo cruza nome e preview da mesma conversa", () => {
    expect(matchesConversationSearch(sebastiao, "sebastiao orcamento")).toBe(true);
    expect(matchesConversationSearch(sebastiao, "orcamento conceicao")).toBe(true);
    // Termo de outra conversa não casa (AND, não OR entre conversas).
    expect(matchesConversationSearch(sebastiao, "sebastiao gracas")).toBe(false);
    expect(matchesConversationSearch(maria, "maria orcamento")).toBe(false);
  });

  it("consulta vazia/só espaços não filtra", () => {
    expect(matchesConversationSearch(sebastiao, "")).toBe(true);
    expect(matchesConversationSearch(sebastiao, "   ")).toBe(true);
  });

  it("termo impesquisável falha fechado, nunca lista tudo", () => {
    expect(matchesConversationSearch(sebastiao, "%%%")).toBe(false);
    expect(matchesConversationSearch(sebastiao, "___")).toBe(false);
    expect(matchesConversationSearch(sebastiao, "%%% sebastiao")).toBe(false);
  });

  it("termo ausente não casa", () => {
    expect(matchesConversationSearch(sebastiao, "zzz-sem-match")).toBe(false);
    expect(matchesConversationSearch(maria, "sebastiao")).toBe(false);
  });
});
