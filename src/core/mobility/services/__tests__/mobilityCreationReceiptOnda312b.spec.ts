import { beforeEach, describe, expect, it, vi } from "vitest";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import { MobilityCreationService } from "../MobilityCreationService";

const QUOTE_ID = "123e4567-e89b-12d3-a456-426614174000";
const OTHER_QUOTE_ID = "123e4567-e89b-12d3-a456-426614174099";
const RIDE_ID = "123e4567-e89b-12d3-a456-426614174001";

describe("recibo de criacao de corrida/entrega fail-closed (onda312b)", () => {
  beforeEach(() => brokerMock.mockReset());

  it("recibo provado passa normalizado (trim) e quote conferida", async () => {
    brokerMock.mockResolvedValue({
      success: true,
      ride_id: `  ${RIDE_ID}  `,
      status: "requested",
      quote_id: QUOTE_ID,
    });
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
    ).resolves.toEqual({
      success: true,
      ride_id: RIDE_ID,
      status: "requested",
      quote_id: QUOTE_ID,
    });
  });

  it("sucesso sem ride_id provado nunca vira sucesso (branco, numero, objeto, ausente)", async () => {
    for (const receipt of [
      { success: true, ride_id: "   " },
      { success: true, ride_id: 42 },
      { success: true, ride_id: { id: RIDE_ID } },
      { success: true },
      { success: "true", ride_id: RIDE_ID },
      null,
      [],
      "ok",
    ]) {
      brokerMock.mockResolvedValue(receipt);
      await expect(
        MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
      ).rejects.toThrow(/Recibo de criação da mobilidade inválido/);
    }
  });

  it("recibo de outra cotacao nao prova esta criacao (corrida e entrega)", async () => {
    brokerMock.mockResolvedValue({
      success: true,
      ride_id: RIDE_ID,
      quote_id: OTHER_QUOTE_ID,
    });
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
    ).rejects.toThrow(/Recibo de criação da mobilidade inválido/);
    await expect(
      MobilityCreationService.createDelivery({
        priceQuoteId: QUOTE_ID,
        sourceType: "passenger",
        recipientName: "Maria",
      }),
    ).rejects.toThrow(/Recibo de criação da mobilidade inválido/);
  });

  it("status/reason fora do tipo invalidam o recibo; falha provada continua falha com motivo", async () => {
    brokerMock.mockResolvedValue({
      success: true,
      ride_id: RIDE_ID,
      status: 42,
    });
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
    ).rejects.toThrow(/Recibo de criação da mobilidade inválido/);

    brokerMock.mockResolvedValue({ success: false, reason: "quote expirada" });
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
    ).resolves.toEqual({ success: false, reason: "quote expirada" });

    brokerMock.mockResolvedValue({ success: false, reason: { code: 1 } });
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID }),
    ).rejects.toThrow(/Recibo de criação da mobilidade inválido/);
  });
});
