import { describe, expect, it } from "vitest";
import {
  resolveIssuePriorityBadge,
  resolveIssueStatusBadge,
} from "../AdminCommunityIssueBadges.model";

describe("AdminCommunityIssueBadges (onda 347A)", () => {
  it("status do contrato usa o label SSOT, com acento", () => {
    expect(resolveIssueStatusBadge("aberto")).toEqual({
      variant: "default",
      label: "Aberto",
      known: true,
    });
    expect(resolveIssueStatusBadge("em_analise")).toEqual({
      variant: "secondary",
      label: "Em análise",
      known: true,
    });
    expect(resolveIssueStatusBadge("rejeitado")).toEqual({
      variant: "destructive",
      label: "Rejeitado",
      known: true,
    });
  });

  it("status fora do contrato não vira 'Aberto'", () => {
    expect(resolveIssueStatusBadge("arquivado")).toEqual({
      variant: "outline",
      label: "Status desconhecido: arquivado",
      known: false,
    });
    expect(resolveIssueStatusBadge("toString").known).toBe(false);
    expect(resolveIssueStatusBadge(" aberto ").known).toBe(false);
  });

  it("status ausente/vazio é desconhecido, sem inventar", () => {
    for (const value of ["", "   ", null, undefined, 42]) {
      expect(resolveIssueStatusBadge(value)).toEqual({
        variant: "outline",
        label: "Status desconhecido",
        known: false,
      });
    }
  });

  it("prioridade do contrato usa o label SSOT", () => {
    expect(resolveIssuePriorityBadge("media")).toEqual({
      variant: "secondary",
      label: "Média",
      known: true,
    });
    expect(resolveIssuePriorityBadge("urgente")).toEqual({
      variant: "destructive",
      label: "Urgente",
      known: true,
    });
  });

  it("prioridade fora do contrato não vira 'Média'", () => {
    expect(resolveIssuePriorityBadge("critica")).toEqual({
      variant: "outline",
      label: "Prioridade desconhecida: critica",
      known: false,
    });
    expect(resolveIssuePriorityBadge("constructor").known).toBe(false);
  });

  it("prioridade ausente/vazia é desconhecida, sem inventar", () => {
    for (const value of ["", null, undefined]) {
      expect(resolveIssuePriorityBadge(value)).toEqual({
        variant: "outline",
        label: "Prioridade desconhecida",
        known: false,
      });
    }
  });
});
