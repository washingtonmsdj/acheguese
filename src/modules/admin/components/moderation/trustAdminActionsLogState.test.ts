import { describe, expect, it } from "vitest";

import type { TrustAdminAction } from "@/core/trust";

import {
  filterTrustAdminActions,
  nextTrustAdminActionsCursor,
  resolveTrustAdminActionsLogState,
} from "./trustAdminActionsLogState";

function action(id: string, overrides: Partial<TrustAdminAction> = {}): TrustAdminAction {
  return {
    id,
    trust_event_id: null,
    subject_profile_id: "subject-1",
    subject_role: "customer",
    action_type: "warning",
    applied_by_profile_id: "admin-1",
    reason: "spam repetido",
    notes: null,
    starts_at: "2026-12-18T00:00:00.000Z",
    ends_at: null,
    metadata: {},
    created_at: "2026-12-18T00:00:00.000Z",
    ...overrides,
  } as TrustAdminAction;
}

describe("resolveTrustAdminActionsLogState", () => {
  it("erro sem dado provado é erro, nunca vazio", () => {
    expect(
      resolveTrustAdminActionsLogState({ isLoading: false, isError: true, loadedCount: 0 }),
    ).toEqual({ state: "error", isStale: false });
  });

  it("vazio só com leitura provada e zero itens", () => {
    expect(
      resolveTrustAdminActionsLogState({ isLoading: false, isError: false, loadedCount: 0 }),
    ).toEqual({ state: "empty", isStale: false });
  });

  it("loading inicial não afirma vazio", () => {
    expect(
      resolveTrustAdminActionsLogState({ isLoading: true, isError: false, loadedCount: 0 }),
    ).toEqual({ state: "loading", isStale: false });
  });

  it("erro de atualização mantém lista carregada marcada desatualizada", () => {
    expect(
      resolveTrustAdminActionsLogState({ isLoading: false, isError: true, loadedCount: 3 }),
    ).toEqual({ state: "ready", isStale: true });
  });
});

describe("nextTrustAdminActionsCursor", () => {
  it("página cheia gera cursor no último item", () => {
    const page = [action("b"), action("a", { created_at: "2026-12-17T00:00:00.000Z" })];
    expect(nextTrustAdminActionsCursor(page, 2)).toEqual({
      createdAt: "2026-12-17T00:00:00.000Z",
      id: "a",
    });
  });

  it("página curta ou vazia prova o fim do log", () => {
    expect(nextTrustAdminActionsCursor([action("a")], 2)).toBeUndefined();
    expect(nextTrustAdminActionsCursor([], 2)).toBeUndefined();
  });
});

describe("filterTrustAdminActions", () => {
  it("busca vazia devolve tudo que foi carregado", () => {
    const actions = [action("a"), action("b")];
    expect(filterTrustAdminActions(actions, "  ")).toHaveLength(2);
  });

  it("filtra por motivo/admin sem inventar resultado fora do carregado", () => {
    const actions = [
      action("a"),
      action("b", { reason: "fraude", applied_by_profile_id: "admin-9" }),
    ];
    expect(filterTrustAdminActions(actions, "FRAUDE").map((a) => a.id)).toEqual(["b"]);
    expect(filterTrustAdminActions(actions, "inexistente")).toEqual([]);
  });
});
