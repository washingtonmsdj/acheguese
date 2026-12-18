import { describe, expect, it } from "vitest";
import {
  canTransitionPrivacyRequest,
  privacyListReadState,
  privacyPageClamp,
} from "./adminPrivacyRequestsReadState";

describe("privacyListReadState (onda 328A)", () => {
  it("carga sem dado nunca afirma fila vazia", () => {
    expect(
      privacyListReadState({
        isLoading: true,
        isError: false,
        hasData: false,
        itemCount: 0,
      }),
    ).toBe("loading");
    // Dado ausente sem flag de carga também não é vazio provado.
    expect(
      privacyListReadState({
        isLoading: false,
        isError: false,
        hasData: false,
        itemCount: 0,
      }),
    ).toBe("loading");
  });

  it("erro sem dado é erro, não fila limpa", () => {
    expect(
      privacyListReadState({
        isLoading: false,
        isError: true,
        hasData: false,
        itemCount: 0,
      }),
    ).toBe("error");
  });

  it("erro com dado provado mantém a fila (stale), inclusive vazia provada", () => {
    expect(
      privacyListReadState({
        isLoading: false,
        isError: true,
        hasData: true,
        itemCount: 3,
      }),
    ).toBe("stale");
    expect(
      privacyListReadState({
        isLoading: false,
        isError: true,
        hasData: true,
        itemCount: 0,
      }),
    ).toBe("stale");
  });

  it("vazio só com leitura provada; com itens é ready", () => {
    expect(
      privacyListReadState({
        isLoading: false,
        isError: false,
        hasData: true,
        itemCount: 0,
      }),
    ).toBe("empty");
    expect(
      privacyListReadState({
        isLoading: false,
        isError: false,
        hasData: true,
        itemCount: 1,
      }),
    ).toBe("ready");
  });
});

describe("privacyPageClamp (onda 328A)", () => {
  const base = {
    pageSize: 25,
    hasData: true,
    isFetching: false,
    isError: false,
  };

  it("erro/carga/sem dado nunca jogam o operador para a página 1", () => {
    expect(
      privacyPageClamp({ ...base, page: 5, total: 0, isError: true }),
    ).toBeNull();
    expect(
      privacyPageClamp({ ...base, page: 5, total: 0, isFetching: true }),
    ).toBeNull();
    expect(
      privacyPageClamp({ ...base, page: 5, total: 0, hasData: false }),
    ).toBeNull();
  });

  it("corrige só sobre total provado além da última página", () => {
    expect(privacyPageClamp({ ...base, page: 5, total: 30 })).toBe(2);
    expect(privacyPageClamp({ ...base, page: 2, total: 30 })).toBeNull();
    expect(privacyPageClamp({ ...base, page: 3, total: 0 })).toBe(1);
    expect(privacyPageClamp({ ...base, page: 1, total: 0 })).toBeNull();
  });

  it("entrada malformada não corrige página", () => {
    expect(privacyPageClamp({ ...base, page: 0, total: 30 })).toBeNull();
    expect(privacyPageClamp({ ...base, page: 2.5, total: 30 })).toBeNull();
    expect(privacyPageClamp({ ...base, page: 5, total: -1 })).toBeNull();
    expect(
      privacyPageClamp({ ...base, page: 5, total: 30, pageSize: 0 }),
    ).toBeNull();
  });
});

describe("canTransitionPrivacyRequest (onda 328A)", () => {
  const base = {
    detailId: "req-1",
    selectedId: "req-1",
    nextStatus: "in_review",
    availableTransitions: ["in_review", "cancelled"],
    isDetailError: false,
    isDetailFetching: false,
  };

  it("permite transição do pedido selecionado para status permitido", () => {
    expect(canTransitionPrivacyRequest(base)).toBe(true);
  });

  it("bloqueia outro pedido, status não permitido e detalhe em erro/carga", () => {
    expect(canTransitionPrivacyRequest({ ...base, detailId: "req-2" })).toBe(
      false,
    );
    expect(canTransitionPrivacyRequest({ ...base, selectedId: null })).toBe(
      false,
    );
    expect(
      canTransitionPrivacyRequest({ ...base, nextStatus: "completed" }),
    ).toBe(false);
    expect(canTransitionPrivacyRequest({ ...base, nextStatus: "" })).toBe(
      false,
    );
    expect(canTransitionPrivacyRequest({ ...base, isDetailError: true })).toBe(
      false,
    );
    expect(
      canTransitionPrivacyRequest({ ...base, isDetailFetching: true }),
    ).toBe(false);
  });
});
