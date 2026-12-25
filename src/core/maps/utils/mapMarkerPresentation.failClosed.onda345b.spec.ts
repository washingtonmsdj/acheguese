import { describe, expect, it } from "vitest";
import {
  getMapCategoryLabel,
  getMapMarkerCategory,
  getMapMarkerCategoryLabel,
} from "./mapMarkerPresentation";
import type { MapMarker } from "@/core/maps/types/core";

function marker(partial: Record<string, unknown>): MapMarker {
  return {
    id: "m1",
    type: "business",
    coordinates: { latitude: -12.97, longitude: -38.5 },
    title: "Local",
    status: "active",
    ...partial,
  } as MapMarker;
}

describe("mapMarkerPresentation fail-closed (onda 345B)", () => {
  it("tipo provado sem categoria usa o label SSOT, nunca o slug em inglês", () => {
    expect(getMapMarkerCategoryLabel(marker({ type: "tourist_point" }))).toBe(
      "Ponto Turístico",
    );
    expect(getMapMarkerCategoryLabel(marker({ type: "user_location" }))).toBe(
      "Lugar marcado",
    );
    expect(getMapMarkerCategoryLabel(marker({ type: "service" }))).toBe(
      "Serviço",
    );
  });

  it("tipo desconhecido/ausente/sentinela não vira outro tipo nem ecoa o slug", () => {
    for (const type of ["cluster", "inventado", "", "undefined", "null", null, undefined, 42]) {
      expect(
        getMapMarkerCategoryLabel(
          marker({ type, metadata: { category: "farmacia" } }),
        ),
      ).toBe("Tipo desconhecido");
    }
    expect(getMapMarkerCategoryLabel(null as never)).toBe("Tipo desconhecido");
    // chaves de protótipo não são tipos provados
    expect(getMapMarkerCategoryLabel(marker({ type: "toString" }))).toBe(
      "Tipo desconhecido",
    );
  });

  it("categoria de empresa só entra provada e canônica (faceta/filtro)", () => {
    expect(
      getMapMarkerCategory(marker({ metadata: { category: "farmacia" } })),
    ).toBe("farmacia");
    // alias conhecido do SSOT canoniza: mesma faceta, não duas
    expect(
      getMapMarkerCategory(marker({ metadata: { category: " Gastronomia " } })),
    ).toBe("restaurante");
    expect(
      getMapMarkerCategory(marker({ metadata: { category: "outros" } })),
    ).toBe("outros");
    // inventada/sentinela/não-string não vira faceta nem "Outros" afirmado
    for (const category of ["inventada_xyz", "undefined", "null", "  ", "", 42, null]) {
      expect(getMapMarkerCategory(marker({ metadata: { category } }))).toBeNull();
    }
    expect(getMapMarkerCategory(marker({ metadata: null }))).toBeNull();
    expect(getMapMarkerCategory(null as never)).toBeNull();
  });

  it("label de empresa: provada usa SSOT, desconhecida nunca vira Outros", () => {
    expect(
      getMapMarkerCategoryLabel(
        marker({ metadata: { category: "farmacia" } }),
      ),
    ).toBe("Farmácias");
    // categoria inventada cai no tipo provado, não afirma "Outros"
    expect(
      getMapMarkerCategoryLabel(
        marker({ metadata: { category: "inventada_xyz" } }),
      ),
    ).toBe("Negócio");
    expect(getMapCategoryLabel("farmacia")).toBe("Farmácias");
    expect(getMapCategoryLabel("outros")).toBe("Outros");
    for (const category of ["", "  ", "undefined", "null", null, undefined, 42]) {
      expect(getMapCategoryLabel(category as never)).toBe(
        "Categoria desconhecida",
      );
    }
  });

  it("categoria livre de outro tipo é limpa, nunca Outros nem sentinela", () => {
    expect(
      getMapMarkerCategory(
        marker({ type: "event", metadata: { category: "  show   ao vivo " } }),
      ),
    ).toBe("show ao vivo");
    expect(
      getMapMarkerCategoryLabel(
        marker({ type: "event", metadata: { category: "show_ao_vivo" } }),
      ),
    ).toBe("Show ao vivo");
    expect(
      getMapMarkerCategory(
        marker({ type: "event", metadata: { category: "undefined" } }),
      ),
    ).toBeNull();
    expect(
      getMapMarkerCategoryLabel(
        marker({ type: "event", metadata: { category: "undefined" } }),
      ),
    ).toBe("Evento");
    // faceta de evento rotulada pela mesma função da página: não é "Outros"
    expect(getMapCategoryLabel("show ao vivo")).toBe("Show ao vivo");
  });
});
