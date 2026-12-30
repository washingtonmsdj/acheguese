import { describe, expect, it } from "vitest";

import { resolveClaimsListState } from "../adminReivindicacoesState";

// Onda 304A (composto com stale da main): erro nunca e empty; com
// lista confirmada, refetch falho e stale sobre a lista.
describe("estado da lista (304A)", () => {
  it("erro nunca e empty", () => {
    expect(
      resolveClaimsListState({ loading: false, loadError: true, count: 0 }),
    ).toBe("error");
    expect(
      resolveClaimsListState({ loading: false, loadError: false, count: 0 }),
    ).toBe("empty");
    expect(
      resolveClaimsListState({ loading: true, loadError: true, count: 0 }),
    ).toBe("loading");
    // Stale: lista confirmada nao some em refetch falho/carregando.
    expect(
      resolveClaimsListState({ loading: false, loadError: true, count: 3 }),
    ).toBe("list");
    expect(
      resolveClaimsListState({ loading: true, loadError: false, count: 3 }),
    ).toBe("loading");
  });
});
