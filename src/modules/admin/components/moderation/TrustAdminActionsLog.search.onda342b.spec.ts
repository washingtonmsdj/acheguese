import { describe, expect, it } from "vitest";
import type { TrustAdminAction } from "@/core/trust";
import {
  matchesTrustAdminActionSearch,
  trustAdminActionLabel,
} from "./TrustAdminActionsLog.search";

// Onda 342B (busca): o audit log de moderacao filtrava com frase
// exata sensivel a acento num texto concatenado — "cristovao
// reincidencia" nao achava a acao ja carregada, e o rotulo exibido
// no badge ("Aviso", "Restricao temporaria", "Desbloqueio") nao era
// pesquisavel. Matcher via SSOT matchesNearbySearch.

const action: TrustAdminAction = {
  id: "action-1",
  trust_event_id: null,
  subject_profile_id: "perfil-alvo-123",
  subject_role: "merchant",
  action_type: "temporary_restriction",
  applied_by_profile_id: "admin-456",
  reason: "Spam em São Cristóvão",
  notes: "Reincidência após aviso",
  starts_at: "2026-12-18T00:00:00.000Z",
  ends_at: null,
  metadata: {},
  created_at: "2026-12-18T00:00:00.000Z",
};

describe("matchesTrustAdminActionSearch (onda 342B)", () => {
  it("multi-termo sem acento entre motivo e notas, em qualquer ordem", () => {
    expect(matchesTrustAdminActionSearch(action, "cristovao reincidencia")).toBe(true);
    expect(matchesTrustAdminActionSearch(action, "reincidencia sao spam")).toBe(true);
    expect(matchesTrustAdminActionSearch(action, "spam conceicao")).toBe(false);
  });

  it("rotulo exibido no badge e pesquisavel, com ou sem acento", () => {
    expect(matchesTrustAdminActionSearch(action, "restrição temporária")).toBe(true);
    expect(matchesTrustAdminActionSearch(action, "temporary restriction")).toBe(true);
    expect(
      matchesTrustAdminActionSearch(
        { ...action, action_type: "clear_restriction" },
        "desbloqueio",
      ),
    ).toBe(true);
    expect(
      matchesTrustAdminActionSearch({ ...action, action_type: "warning" }, "aviso"),
    ).toBe(true);
  });

  it("papel e ids seguem pesquisaveis; notas nulas toleradas", () => {
    expect(matchesTrustAdminActionSearch(action, "merchant perfil-alvo")).toBe(true);
    expect(
      matchesTrustAdminActionSearch({ ...action, notes: null }, "cristovao"),
    ).toBe(true);
  });

  it("consulta vazia nao filtra; impesquisavel nao casa nada", () => {
    expect(matchesTrustAdminActionSearch(action, "")).toBe(true);
    expect(matchesTrustAdminActionSearch(action, "   ")).toBe(true);
    expect(matchesTrustAdminActionSearch(action, "%%%")).toBe(false);
    expect(matchesTrustAdminActionSearch(action, "___")).toBe(false);
  });

  it("rotulo unico para badge e busca", () => {
    expect(trustAdminActionLabel("warning")).toBe("Aviso");
    expect(trustAdminActionLabel("temporary_restriction")).toBe(
      "Restricao temporaria",
    );
    expect(trustAdminActionLabel("clear_restriction")).toBe("Desbloqueio");
  });
});
