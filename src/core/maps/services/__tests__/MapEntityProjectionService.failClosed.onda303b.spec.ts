import { describe, expect, it } from "vitest";
import { MapEntityProjectionService } from "../MapEntityProjectionService";

const projection = new MapEntityProjectionService();
const base = {
  id: "business-1",
  name: "Padaria Central",
  latitude: -12.9714,
  longitude: -38.5014,
  status: "active",
};

function project(extra: Record<string, unknown>) {
  return projection.projectEntity({ ...base, ...extra }, "business");
}

describe("MapEntityProjectionService fail-closed (onda 303B)", () => {
  it("coordenada vazia/booleana/array não inventa posição (Number('')=0)", () => {
    expect(project({ latitude: "" })).toBeNull();
    expect(project({ latitude: "   " })).toBeNull();
    expect(project({ longitude: "" })).toBeNull();
    expect(project({ latitude: true })).toBeNull();
    expect(project({ latitude: [] })).toBeNull();
    expect(project({ latitude: [-12.9714] })).toBeNull();
    expect(project({ latitude: "abc" })).toBeNull();
    expect(project({ latitude: Number.NaN })).toBeNull();
    expect(project({ latitude: 999 })).toBeNull();
  });

  it("string numérica válida segue projetando com número", () => {
    const marker = project({ latitude: "-12.9714", longitude: " -38.5014 " });
    expect(marker?.coordinates).toEqual({
      latitude: -12.9714,
      longitude: -38.5014,
    });
  });

  it("coordenada direta inválida cai para address/location válidos", () => {
    const fromAddress = project({
      latitude: "",
      longitude: null,
      address: { latitude: -12.98, longitude: -38.51 },
    });
    expect(fromAddress?.coordinates).toEqual({
      latitude: -12.98,
      longitude: -38.51,
    });

    const fromLocation = project({
      latitude: 999,
      longitude: 999,
      address: { latitude: "x", longitude: "y" },
      location: { latitude: -13.01, longitude: -38.52 },
    });
    expect(fromLocation?.coordinates).toEqual({
      latitude: -13.01,
      longitude: -38.52,
    });
  });

  it("status desconhecido nunca vira active", () => {
    for (const status of [
      "suspended",
      "blocked",
      "draft",
      "rejected",
      "cancelled",
      "closed",
      "archived",
    ]) {
      expect(project({ status })?.status).toBe("inactive");
    }
  });

  it("status ausente/vazio não afirma active", () => {
    expect(project({ status: undefined })?.status).toBe("inactive");
    expect(project({ status: "" })?.status).toBe("inactive");
    expect(project({ status: "   " })?.status).toBe("inactive");
  });

  it("status conhecidos seguem mapeados (com trim/caixa)", () => {
    expect(project({ status: "active" })?.status).toBe("active");
    expect(project({ status: " ATIVO " })?.status).toBe("active");
    expect(project({ status: "pendente" })?.status).toBe("pending");
    expect(project({ status: "expirado" })?.status).toBe("expired");
    expect(project({ status: "inativo" })?.status).toBe("inactive");
  });

  it("entidade válida projeta marcador completo", () => {
    const marker = project({});
    expect(marker?.id).toBe("business-1");
    expect(marker?.status).toBe("active");
    expect(marker?.coordinates).toEqual({
      latitude: -12.9714,
      longitude: -38.5014,
    });
  });
});
