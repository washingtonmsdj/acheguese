import { describe, expect, it } from "vitest";
import { resolveRelatedBusinessLocationLabel } from "./relatedBusinessMeta";

describe("resolveRelatedBusinessLocationLabel (onda 346A)", () => {
  it("usa a distância provada, aparada", () => {
    expect(
      resolveRelatedBusinessLocationLabel({
        distance: " 500 m ",
        locationLabel: "Centro",
      }),
    ).toBe("500 m");
  });

  it("sem distância, usa o rótulo de localização provado", () => {
    expect(
      resolveRelatedBusinessLocationLabel({
        distance: "  ",
        locationLabel: " Centro ",
      }),
    ).toBe("Centro");
    expect(
      resolveRelatedBusinessLocationLabel({ locationLabel: "Centro" }),
    ).toBe("Centro");
  });

  it("sem distância nem localização provadas, não afirma lugar nenhum", () => {
    // Relacionadas vêm de getSimilarBusinesses (mesma categoria, sem
    // filtro de território): cair para o território da empresa atual
    // afirmaria uma localização que ninguém provou.
    expect(resolveRelatedBusinessLocationLabel({})).toBeNull();
    expect(
      resolveRelatedBusinessLocationLabel({ distance: "", locationLabel: null }),
    ).toBeNull();
    expect(
      resolveRelatedBusinessLocationLabel({ distance: " ", locationLabel: "  " }),
    ).toBeNull();
  });
});
