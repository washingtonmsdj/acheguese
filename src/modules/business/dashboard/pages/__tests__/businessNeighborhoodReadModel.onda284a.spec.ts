import { describe, expect, it } from "vitest";
import { mapBusinessDataToBusiness } from "@/core/business/services/business.mappers";
import type { BusinessDataWithProfiles } from "@/core/business/types";
import { businessLocationInitialAddress } from "@/modules/business/dashboard/pages/businessLocationInitial";

/**
 * Onda 284A — bairro salvo some no Gestor.
 *
 * A escrita persiste o bairro em metadata.neighborhood (buildMetadata) e a
 * busca filtra por metadata->>neighborhood, mas o read model descartava o
 * campo e a tela de Localização inicializava o formulário sem bairro:
 * sempre em branco ao reabrir, e o próximo salvar enviava neighborhood
 * undefined. Cidade/UF já faziam o caminho completo via business_city/state.
 */
function record(metadata: Record<string, unknown>): BusinessDataWithProfiles {
  return {
    id: "bd-1",
    profile_id: "profile-1",
    location_id: "loc-1",
    business_name: "Padaria Teste",
    business_city: "Salvador",
    business_state: "BA",
    business_zip: "41900-000",
    metadata,
    address: {
      street: "Rua Direta",
      number: "100",
      complement: null,
      postal_code: "41900-000",
      latitude: -13.0,
      longitude: -38.47,
    },
  } as BusinessDataWithProfiles;
}

describe("bairro da empresa no read model (onda 284A)", () => {
  it("metadata.neighborhood chega em business_neighborhood", () => {
    const business = mapBusinessDataToBusiness(
      record({ neighborhood: "Nordeste de Amaralina" }),
    );
    expect(business.business_neighborhood).toBe("Nordeste de Amaralina");
  });

  it("bairro em branco ou não-texto vira ausência, nunca texto fabricado", () => {
    expect(
      mapBusinessDataToBusiness(record({ neighborhood: "   " }))
        .business_neighborhood,
    ).toBeUndefined();
    expect(
      mapBusinessDataToBusiness(record({ neighborhood: 42 }))
        .business_neighborhood,
    ).toBeUndefined();
    expect(
      mapBusinessDataToBusiness(record({})).business_neighborhood,
    ).toBeUndefined();
  });

  it("formulário de Localização abre com o bairro salvo", () => {
    const business = mapBusinessDataToBusiness(
      record({ neighborhood: "Nordeste de Amaralina" }),
    );
    const initial = businessLocationInitialAddress(business);
    expect(initial.neighborhood).toBe("Nordeste de Amaralina");
    expect(initial.city).toBe("Salvador");
    expect(initial.state).toBe("BA");
    expect(initial.street).toBe("Rua Direta");
  });

  it("sem bairro salvo o campo abre vazio (não inventa a partir do território)", () => {
    const business = mapBusinessDataToBusiness(record({}));
    expect(businessLocationInitialAddress(business).neighborhood).toBe("");
  });
});
