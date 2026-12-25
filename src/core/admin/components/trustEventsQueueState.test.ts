import { describe, expect, it } from "vitest";
import {
  mergeTrustEventPages,
  nextTrustEventsCursor,
  resolveTrustEventsQueueState,
  TRUST_EVENTS_QUEUE_PAGE_SIZE,
} from "./trustEventsQueueState";

describe("resolveTrustEventsQueueState (onda 301A)", () => {
  it("erro sem leitura provada e erro, nunca fila vazia", () => {
    expect(
      resolveTrustEventsQueueState({
        hasLoaded: false,
        loading: false,
        loadError: true,
      }),
    ).toBe("error");
  });

  it("carregando sem leitura provada e loading", () => {
    expect(
      resolveTrustEventsQueueState({
        hasLoaded: false,
        loading: true,
        loadError: false,
      }),
    ).toBe("loading");
  });

  it("erro com lista provada mantem lista desatualizada", () => {
    expect(
      resolveTrustEventsQueueState({
        hasLoaded: true,
        loading: false,
        loadError: true,
      }),
    ).toBe("stale");
  });

  it("leitura provada sem erro e ready (vazio provado incluso)", () => {
    expect(
      resolveTrustEventsQueueState({
        hasLoaded: true,
        loading: false,
        loadError: false,
      }),
    ).toBe("ready");
  });
});

describe("nextTrustEventsCursor (onda 301A)", () => {
  const page = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: `id-${count - index}`,
      created_at: `2026-12-18T00:00:${String(count - index).padStart(2, "0")}Z`,
    }));

  it("pagina cheia gera cursor no ultimo item", () => {
    const full = page(TRUST_EVENTS_QUEUE_PAGE_SIZE);
    const last = full[full.length - 1];
    expect(nextTrustEventsCursor(full)).toEqual({
      createdAt: last?.created_at,
      id: last?.id,
    });
  });

  it("pagina curta prova o fim", () => {
    expect(nextTrustEventsCursor(page(3))).toBeNull();
  });

  it("pagina vazia prova o fim", () => {
    expect(nextTrustEventsCursor([])).toBeNull();
  });
});

describe("mergeTrustEventPages (onda 301A)", () => {
  it("anexa pagina antiga sem duplicar ids ja carregados", () => {
    const merged = mergeTrustEventPages(
      [{ id: "a" }, { id: "b" }],
      [{ id: "b" }, { id: "c" }],
    );
    expect(merged.map((event) => event.id)).toEqual(["a", "b", "c"]);
  });
});
