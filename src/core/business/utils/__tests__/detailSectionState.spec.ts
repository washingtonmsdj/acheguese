import { describe, expect, it } from "vitest";
import { resolveDetailSectionState } from "../detailSectionState";

describe("detailSectionState: erro != vazio (onda 27)", () => {
  it("sem itens e com erro de leitura => error, nunca empty", () => {
    expect(resolveDetailSectionState({ itemCount: 0, hasError: true })).toBe("error");
  });

  it("sem itens e sem erro => empty genuino", () => {
    expect(resolveDetailSectionState({ itemCount: 0, hasError: false })).toBe("empty");
  });

  it("com itens => content mesmo se refetch falhar", () => {
    expect(resolveDetailSectionState({ itemCount: 3, hasError: true })).toBe("content");
    expect(resolveDetailSectionState({ itemCount: 3, hasError: false })).toBe("content");
  });
});
