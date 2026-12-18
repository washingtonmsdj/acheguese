import { describe, expect, it } from "vitest";
import {
  resolveIssueCategoryLabel,
  resolveIssueReportReasonLabel,
} from "../AdminCommunityIssueLabels.model";

describe("AdminCommunityIssueLabels onda349", () => {
  it("categoria conhecida usa label do SSOT", () => {
    expect(resolveIssueCategoryLabel("buraco_via")).toEqual({ label: "Buraco na via", known: true });
    expect(resolveIssueCategoryLabel("outro")).toEqual({ label: "Outro", known: true });
  });
  it("categoria fora do contrato nao vira celula em branco nem Outro", () => {
    expect(resolveIssueCategoryLabel("enchente")).toEqual({
      label: "Categoria desconhecida: enchente", known: false,
    });
  });
  it("categoria ausente/vazia/nao-string e desconhecida sem valor inventado", () => {
    for (const v of [undefined, null, "", "  ", 42, {}]) {
      expect(resolveIssueCategoryLabel(v)).toEqual({ label: "Categoria desconhecida", known: false });
    }
  });
  it("sem trim silencioso: valor com espaco nao casa com o contrato", () => {
    expect(resolveIssueCategoryLabel(" buraco_via ").known).toBe(false);
  });
  it("motivo de report conhecido usa label do SSOT", () => {
    expect(resolveIssueReportReasonLabel("spam")).toEqual({ label: "Spam", known: true });
  });
  it("motivo fora do contrato/ausente nao vira badge em branco", () => {
    expect(resolveIssueReportReasonLabel("odio")).toEqual({
      label: "Motivo desconhecido: odio", known: false,
    });
    expect(resolveIssueReportReasonLabel(undefined)).toEqual({
      label: "Motivo desconhecido", known: false,
    });
  });
});
