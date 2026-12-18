import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveGroupMembersTotal } from "./GrupoDetailShared";

// Onda 332B (comunidade2): a lista de membros carrega no máximo 50
// (GroupService.getGroupMembers), mas o cabeçalho e a aba do detalhe
// exibiam members.length como total — grupo com 120 membros afirmava
// "50 membros" no topo e na aba, contradizendo o painel (314B).
describe("resolveGroupMembersTotal — total nunca é o tamanho da página", () => {
  it("usa o contador do grupo quando ele supera a página carregada", () => {
    expect(resolveGroupMembersTotal(120, 50)).toBe(120);
  });

  it("usa a página carregada como piso quando o contador está defasado", () => {
    expect(resolveGroupMembersTotal(3, 50)).toBe(50);
    expect(resolveGroupMembersTotal(50, 50)).toBe(50);
    expect(resolveGroupMembersTotal(0, 0)).toBe(0);
  });

  it("contador ilegível não vira NaN nem total inventado", () => {
    expect(resolveGroupMembersTotal(Number.NaN, 50)).toBe(50);
    expect(resolveGroupMembersTotal(-4, 2)).toBe(2);
    expect(resolveGroupMembersTotal(undefined, 0)).toBe(0);
    expect(resolveGroupMembersTotal(12.9, 1)).toBe(12);
  });

  it("cabeçalho e aba do detalhe exibem o total resolvido, não members.length", () => {
    const page = readFileSync(
      "src/core/community-groups/pages/GrupoDetailPage.tsx",
      "utf8",
    );
    expect(page).toContain("{totalMembersCount} membros");
    expect(page).toContain("label: `Membros (${totalMembersCount})`");
    expect(page).not.toContain("{members.length} membros");
    expect(page).not.toContain("label: `Membros (${members.length})`");
  });
});
