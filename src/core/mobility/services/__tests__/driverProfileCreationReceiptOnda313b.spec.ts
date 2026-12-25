import { beforeEach, describe, expect, it, vi } from "vitest";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import { MobilityRpcService } from "../MobilityRpcService";

const INPUT = {
  handle: "maria-motorista",
  displayName: "Maria",
  extensionData: {},
};

describe("recibo de criação de perfil de motorista (onda313b)", () => {
  beforeEach(() => brokerMock.mockReset());

  it("sucesso provado passa normalizado", async () => {
    brokerMock.mockResolvedValue({
      success: true,
      data: { profile_id: "  prof-1  ", handle: " maria-motorista " },
    });
    await expect(MobilityRpcService.createDriverProfile(INPUT)).resolves.toEqual({
      success: true,
      data: { profile_id: "prof-1", handle: "maria-motorista" },
    });
  });

  it("falha provada continua falha, sem virar erro novo", async () => {
    brokerMock.mockResolvedValue({ success: false, error: "handle em uso" });
    await expect(MobilityRpcService.createDriverProfile(INPUT)).resolves.toEqual({
      success: false,
      error: "handle em uso",
    });
  });

  it.each([
    ["success texto 'false'", { success: "false", data: { profile_id: "p1", handle: "maria-motorista" } }],
    ["success texto 'true'", { success: "true", data: { profile_id: "p1", handle: "maria-motorista" } }],
    ["sem data", { success: true }],
    ["data nula", { success: true, data: null }],
    ["profile_id em branco", { success: true, data: { profile_id: "   ", handle: "maria-motorista" } }],
    ["profile_id número", { success: true, data: { profile_id: 42, handle: "maria-motorista" } }],
    ["handle ausente", { success: true, data: { profile_id: "p1" } }],
    ["handle de outro perfil", { success: true, data: { profile_id: "p1", handle: "outra-pessoa" } }],
    ["error fora do tipo", { success: false, error: { code: 1 } }],
    ["recibo nulo", null],
    ["recibo lista", []],
  ])("recibo inválido (%s) lança, nunca sucesso falso", async (_label, receipt) => {
    brokerMock.mockResolvedValue(receipt);
    await expect(MobilityRpcService.createDriverProfile(INPUT)).rejects.toThrow(
      /Recibo de criação do perfil de motorista inválido/,
    );
  });

  it("handle pedido em branco recusa antes do broker", async () => {
    await expect(
      MobilityRpcService.createDriverProfile({ ...INPUT, handle: "   " }),
    ).rejects.toThrow(/Recibo de criação do perfil de motorista inválido|handle/);
    expect(brokerMock).not.toHaveBeenCalled();
  });
});
