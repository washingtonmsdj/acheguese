import { beforeEach, describe, expect, it, vi } from "vitest";

const order = vi.fn();
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      // Ordem name+id + range de paginação (Mapa B onda 14): a leitura
      // final é o range, que devolve o resultado mockado.
      chain.order = () => chain;
      chain.range = (...args: unknown[]) => order(...args);
      return chain;
    },
  },
}));

import { ResidentialLocalityService } from "./ResidentialLocalityService";

const service = new ResidentialLocalityService();
const validRow = {
  id: "loc-1",
  city_location_id: "city-1",
  slug: "pituba",
  name: " Pituba ",
  status: "active",
  source: "ibge",
  aliases: ["Pituba", "Pituba"],
  metadata: { zone: "orla" },
};

describe("ResidentialLocalityService.listActiveByCity (onda 328B)", () => {
  beforeEach(() => order.mockReset());

  it("retorna localidade comprovada, normalizada", async () => {
    order.mockResolvedValue({ data: [validRow], error: null });
    await expect(service.listActiveByCity(" city-1 ")).resolves.toEqual([
      { ...validRow, name: "Pituba", aliases: ["Pituba"] },
    ]);
  });

  it("cidade em branco/não-string é erro, nunca lista vazia", async () => {
    await expect(service.listActiveByCity("  ")).rejects.toThrow(/city_location_id/);
    await expect(
      service.listActiveByCity(undefined as never),
    ).rejects.toThrow(/city_location_id/);
    expect(order).not.toHaveBeenCalled();
  });

  it("tabela ausente/falha é erro, nunca 'sem localidades'", async () => {
    order.mockResolvedValue({
      data: null,
      error: { code: "PGRST205", message: "Could not find the table" },
    });
    await expect(service.listActiveByCity("city-1")).rejects.toThrow(
      /Failed to load/,
    );
  });

  it("payload nulo/não-array sem erro é erro, nunca vazio", async () => {
    order.mockResolvedValue({ data: null, error: null });
    await expect(service.listActiveByCity("city-1")).rejects.toThrow(/data/);
  });

  it.each([
    ["id ausente virava 'undefined'", { ...validRow, id: undefined }],
    ["nome em branco", { ...validRow, name: " " }],
    ["slug inválido", { ...validRow, slug: "../admin" }],
    ["status inativo afirmado ativo", { ...validRow, status: "inactive" }],
    ["cidade divergente da pedida", { ...validRow, city_location_id: "city-2" }],
    ["alias não-string", { ...validRow, aliases: [42] }],
    ["metadata array", { ...validRow, metadata: [] }],
    ["linha nula", null],
  ])("rejeita %s", async (_label, row) => {
    order.mockResolvedValue({ data: [row], error: null });
    await expect(service.listActiveByCity("city-1")).rejects.toThrow(
      /Invalid residential locality/,
    );
  });

  it("rejeita id duplicado", async () => {
    order.mockResolvedValue({ data: [validRow, validRow], error: null });
    await expect(service.listActiveByCity("city-1")).rejects.toThrow(/duplicate/);
  });
});
