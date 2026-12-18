import { describe, expect, it } from "vitest";
import {
  appendRelatedItems,
  buildRelatedPage,
  normalizeRelatedPageSize,
} from "./relatedPagination";

describe("relatedPagination (onda282)", () => {
  it("linha extra prova hasMore, não é exibida e cursor é o último visível", () => {
    const page = buildRelatedPage(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      2,
      7,
      (item) => item.id,
    );
    expect(page.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe("b");
    expect(page.total).toBe(7);
  });

  it("última página: sem hasMore/cursor; total honesto pode exceder a página", () => {
    const page = buildRelatedPage([{ id: "a" }], 4, 1, (item) => item.id);
    expect(page).toEqual({
      items: [{ id: "a" }],
      total: 1,
      nextCursor: null,
      hasMore: false,
    });
  });

  it("vazio legítimo é total 0; count ausente vira total null (não inventa)", () => {
    expect(buildRelatedPage([], 4, 0, (i: { id: string }) => i.id).total).toBe(0);
    expect(buildRelatedPage([], 4, null, (i: { id: string }) => i.id).total).toBeNull();
    expect(buildRelatedPage([], 4, undefined, (i: { id: string }) => i.id).total).toBeNull();
  });

  it("append deduplica por id preservando ordem", () => {
    const merged = appendRelatedItems(
      [{ id: "a" }, { id: "b" }],
      [{ id: "b" }, { id: "c" }, { id: "c" }],
      (item) => item.id,
    );
    expect(merged.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("pageSize normaliza NaN/negativo/gigante", () => {
    expect(normalizeRelatedPageSize(undefined, 4, 100)).toBe(4);
    expect(normalizeRelatedPageSize(Number.NaN, 4, 100)).toBe(4);
    expect(normalizeRelatedPageSize(-3, 4, 100)).toBe(1);
    expect(normalizeRelatedPageSize(9999, 4, 100)).toBe(100);
    expect(normalizeRelatedPageSize(4.9, 4, 100)).toBe(4);
  });
});
