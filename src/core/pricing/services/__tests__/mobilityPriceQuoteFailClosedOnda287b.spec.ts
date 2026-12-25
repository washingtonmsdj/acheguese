import { beforeEach, describe, expect, it, vi } from "vitest";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import {
  MOBILITY_QUOTE_MAX_DISTANCE_METERS,
  MOBILITY_QUOTE_MAX_DURATION_SECONDS,
  MobilityPriceQuoteService,
  type MobilityPriceQuote,
  type MobilityPriceQuoteInput,
} from "../MobilityPriceQuoteService";

const PASSENGER_ID = "123e4567-e89b-12d3-a456-426614174000";
const PICKUP_ID = "123e4567-e89b-12d3-a456-426614174001";
const DROPOFF_ID = "123e4567-e89b-12d3-a456-426614174002";
const QUOTE_ID = "123e4567-e89b-12d3-a456-426614174003";
const RULE_ID = "123e4567-e89b-12d3-a456-426614174004";

const input: MobilityPriceQuoteInput = {
  passengerProfileId: PASSENGER_ID,
  mode: "ride",
  pickupAddressId: PICKUP_ID,
  dropoffAddressId: DROPOFF_ID,
};

function validQuote(
  overrides: Partial<MobilityPriceQuote> = {},
): MobilityPriceQuote {
  return {
    quote_id: QUOTE_ID,
    mode: "ride",
    amount: 24.9,
    currency: "BRL",
    distance_meters: 8_500,
    duration_seconds: 1_500,
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    pricing_rule_id: RULE_ID,
    quote_engine_version: "v1",
    ...overrides,
  };
}

describe("cotação de pricing fail-closed (onda287b)", () => {
  beforeEach(() => {
    brokerMock.mockReset();
  });

  it("cotação válida passa e o pedido vai ao broker com ids aparados", async () => {
    brokerMock.mockResolvedValue(validQuote());

    const quote = await MobilityPriceQuoteService.issue({
      ...input,
      passengerProfileId: `  ${PASSENGER_ID}  `,
    });

    expect(quote.amount).toBe(24.9);
    expect(quote.quote_id).toBe(QUOTE_ID);
    expect(brokerMock).toHaveBeenCalledTimes(1);
    expect(brokerMock.mock.calls[0][0].params).toEqual(input);
    expect(brokerMock.mock.calls[0][0].action).toBe("quote");
  });

  it("pedido inválido recusa em PT antes de qualquer chamada ao broker", async () => {
    const invalidInputs = [
      { ...input, mode: "taxi" },
      { ...input, passengerProfileId: "nao-e-uuid" },
      { ...input, pickupAddressId: "" },
      { ...input, dropoffAddressId: "   " },
      // nil UUID é sentinela de ausência, não endereço/perfil real.
      { ...input, pickupAddressId: "00000000-0000-0000-0000-000000000000" },
    ] as MobilityPriceQuoteInput[];

    for (const invalid of invalidInputs) {
      await expect(MobilityPriceQuoteService.issue(invalid)).rejects.toThrow(
        /Cotação de preço da mobilidade inválida ou ausente/,
      );
    }
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("cotação expirada ou com expiração ilegível não vira promessa de preço", async () => {
    for (const expires_at of [
      new Date(Date.now() - 1_000).toISOString(),
      new Date(Date.now()).toISOString(),
      "amanha",
      "",
      42 as never,
    ]) {
      brokerMock.mockResolvedValue(validQuote({ expires_at }));
      await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
        /invalid quote/,
      );
    }
  });

  it("mode divergente do pedido recusa (corrida não consome cotação de entrega)", async () => {
    brokerMock.mockResolvedValue(validQuote({ mode: "motoboy" }));
    await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
      /invalid quote/,
    );

    brokerMock.mockResolvedValue(validQuote({ mode: "ride" }));
    await expect(
      MobilityPriceQuoteService.issue({ ...input, mode: "motoboy" }),
    ).rejects.toThrow(/invalid quote/);
  });

  it("valor que não é dinheiro BRL recusa; DECIMAL string normaliza pra centavos", async () => {
    for (const amount of [0, -1, 10.999, Number.NaN, "abc" as never]) {
      brokerMock.mockResolvedValue(validQuote({ amount }));
      await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
        /invalid quote/,
      );
    }

    brokerMock.mockResolvedValue(
      validQuote({ amount: "24.90" as never, quote_engine_version: " v1 " }),
    );
    const quote = await MobilityPriceQuoteService.issue(input);
    expect(quote.amount).toBe(24.9);
    expect(quote.quote_engine_version).toBe("v1");
  });

  it("ids da resposta não-UUID e moeda divergente recusam", async () => {
    for (const overrides of [
      { quote_id: "qualquer-coisa" },
      { quote_id: "" },
      { pricing_rule_id: "regra-1" },
      { currency: "USD" as never },
      { quote_engine_version: "   " },
    ]) {
      brokerMock.mockResolvedValue(validQuote(overrides));
      await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
        /invalid quote/,
      );
    }
  });

  it("distância/duração fora dos tetos do broker recusam; no teto passa", async () => {
    for (const overrides of [
      { distance_meters: MOBILITY_QUOTE_MAX_DISTANCE_METERS + 1 },
      { distance_meters: 0 },
      { distance_meters: 1.5 },
      { duration_seconds: MOBILITY_QUOTE_MAX_DURATION_SECONDS + 1 },
      { duration_seconds: 0 },
      { duration_seconds: 1.5 },
    ]) {
      brokerMock.mockResolvedValue(validQuote(overrides));
      await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
        /invalid quote/,
      );
    }

    brokerMock.mockResolvedValue(
      validQuote({
        distance_meters: MOBILITY_QUOTE_MAX_DISTANCE_METERS,
        duration_seconds: MOBILITY_QUOTE_MAX_DURATION_SECONDS,
      }),
    );
    await expect(MobilityPriceQuoteService.issue(input)).resolves.toMatchObject({
      distance_meters: MOBILITY_QUOTE_MAX_DISTANCE_METERS,
    });
  });

  it("erro do broker propaga (erro não vira cotação vazia nem preço inventado)", async () => {
    brokerMock.mockRejectedValue(
      new Error("Commercial pricing is not approved for mode ride"),
    );
    await expect(MobilityPriceQuoteService.issue(input)).rejects.toThrow(
      /not approved/,
    );
  });
});
