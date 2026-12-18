import { beforeEach, describe, expect, it } from "vitest";

import {
  SEARCH_HISTORY_TTL_MS,
  clearAllSearchHistory,
  getSearchHistory,
  saveSearchHistory,
} from "@/core/search/services/searchHistoryStorage";

const NOW = 1_700_000_000_000;

describe("searchHistoryStorage (onda 284B)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("expires terms older than the TTL and prunes them from storage", () => {
    saveSearchHistory("pizza", "global", NOW - SEARCH_HISTORY_TTL_MS - 1);
    saveSearchHistory("farmácia", "global", NOW);

    expect(getSearchHistory("global", NOW)).toEqual(["farmácia"]);
    expect(localStorage.getItem("search_history")).not.toContain("pizza");
  });

  it("discards legacy ownerless terms (plain strings, no savedAt)", () => {
    localStorage.setItem("search_history", JSON.stringify(["segredo"]));
    localStorage.setItem(
      "search_history:community:c1",
      JSON.stringify([{ term: "assembleia" }]),
    );

    expect(getSearchHistory("global", NOW)).toEqual([]);
    expect(getSearchHistory("community:c1", NOW)).toEqual([]);
    expect(localStorage.getItem("search_history")).toBeNull();
    expect(localStorage.getItem("search_history:community:c1")).toBeNull();
  });

  it("clearAllSearchHistory removes every scope and nothing else (logout)", () => {
    saveSearchHistory("pizza", "global", NOW);
    saveSearchHistory("assembleia", "community:c1", NOW);
    saveSearchHistory("feira", "territory:t1", NOW);
    localStorage.setItem("search_history_backup", "keep");
    localStorage.setItem("theme", "dark");

    clearAllSearchHistory();

    expect(getSearchHistory("global", NOW)).toEqual([]);
    expect(getSearchHistory("community:c1", NOW)).toEqual([]);
    expect(getSearchHistory("territory:t1", NOW)).toEqual([]);
    expect(localStorage.getItem("search_history_backup")).toBe("keep");
    expect(localStorage.getItem("theme")).toBe("dark");
  });

  it("keeps dedupe by case/accent and refreshes savedAt on re-save", () => {
    saveSearchHistory("Pizza", "global", NOW - 1000);
    saveSearchHistory("pízza", "global", NOW);

    expect(getSearchHistory("global", NOW)).toEqual(["pízza"]);
    const stored = JSON.parse(localStorage.getItem("search_history") ?? "[]");
    expect(stored).toEqual([{ term: "pízza", savedAt: NOW }]);
  });
});
