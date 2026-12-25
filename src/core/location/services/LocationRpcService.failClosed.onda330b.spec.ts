import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeBroker = vi.fn();

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeNullableSupabaseBroker: (...args: unknown[]) => invokeBroker(...args),
}));

import { LocationRpcService } from "./LocationRpcService";
import { BRAZILIAN_STATES } from "../data/brazilianStates";

const validInput = {
  stateCode: "BA",
  cityName: "Salvador",
  ibgeCode: "2927408",
};

describe("LocationRpcService.upsertCanonicalCityByIbge (onda 330B)", () => {
  beforeEach(() => {
    invokeBroker.mockReset();
    invokeBroker.mockResolvedValue({
      city: { city_id: "city-salvador", state_id: "state-ba" },
    });
  });

  it("semeia com UF, cidade e IBGE provados e normaliza a entrada", async () => {
    await expect(
      LocationRpcService.upsertCanonicalCityByIbge({
        stateCode: " ba ",
        cityName: "  Salvador ",
        ibgeCode: " 2927408 ",
      }),
    ).resolves.toBe(true);

    expect(invokeBroker).toHaveBeenCalledTimes(1);
    expect(invokeBroker).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "upsertCanonicalCityByIbge",
        params: validInput,
      }),
    );
  });

  it.each([
    ["UF inexistente", { ...validInput, stateCode: "XX" }],
    ["UF por extenso", { ...validInput, stateCode: "Bahia" }],
    ["cidade em branco", { ...validInput, cityName: "   " }],
    ["cidade só com dígitos", { ...validInput, cityName: "12345" }],
    ["IBGE curto", { ...validInput, ibgeCode: "123" }],
    ["IBGE longo", { ...validInput, ibgeCode: "29274080" }],
    ["IBGE com letra", { ...validInput, ibgeCode: "292740A" }],
    ["IBGE de outra UF (SP na BA)", { ...validInput, ibgeCode: "3550308" }],
    ["campo não-string", { ...validInput, ibgeCode: 2927408 }],
    ["entrada nula", null],
    ["entrada não-objeto", "BA"],
  ])("não dispara escrita com %s", async (_label, input) => {
    await expect(
      LocationRpcService.upsertCanonicalCityByIbge(input as never),
    ).resolves.toBe(false);
    expect(invokeBroker).not.toHaveBeenCalled();
  });

  it("aceita códigos IBGE reais de capitais de todas as regiões", async () => {
    expect(BRAZILIAN_STATES).toHaveLength(27);
    const samples = [
      { stateCode: "AM", cityName: "Manaus", ibgeCode: "1302603" },
      { stateCode: "CE", cityName: "Fortaleza", ibgeCode: "2304400" },
      { stateCode: "RJ", cityName: "Rio de Janeiro", ibgeCode: "3304557" },
      { stateCode: "RS", cityName: "Porto Alegre", ibgeCode: "4314902" },
      { stateCode: "GO", cityName: "Goiânia", ibgeCode: "5208707" },
      { stateCode: "DF", cityName: "Brasília", ibgeCode: "5300108" },
    ];
    for (const sample of samples) {
      await expect(
        LocationRpcService.upsertCanonicalCityByIbge(sample),
      ).resolves.toBe(true);
    }
    expect(invokeBroker).toHaveBeenCalledTimes(samples.length);
  });

  it.each([
    ["resposta nula", null],
    ["sem cidade", {}],
    ["cidade nula", { city: null }],
    ["city_id undefined literal", { city: { city_id: "undefined", state_id: "state-ba" } }],
    ["city_id em branco", { city: { city_id: "  ", state_id: "state-ba" } }],
    ["sem state_id", { city: { city_id: "city-salvador" } }],
    ["state_id não-string", { city: { city_id: "city-salvador", state_id: 29 } }],
    ["cidade igual ao estado", { city: { city_id: "same", state_id: "same" } }],
    ["resposta array", [{ city: { city_id: "a", state_id: "b" } }]],
  ])("não confirma seed com %s", async (_label, result) => {
    invokeBroker.mockResolvedValue(result);
    await expect(
      LocationRpcService.upsertCanonicalCityByIbge(validInput),
    ).resolves.toBe(false);
  });
});
