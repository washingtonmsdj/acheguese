import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  MOBILITY_CREATION_AVAILABLE_SEATS_MAX,
  MOBILITY_CREATION_OBSERVATION_MAX_LENGTH,
  MOBILITY_CREATION_ORIGIN_MAX_LENGTH,
  assertValidDeliverySourceType,
  assertValidMobilityQuoteId,
  requireCreationRecipientName,
  resolveCreationAvailableSeats,
  resolveCreationPackageSize,
  sanitizeCreationDepartureTime,
  sanitizeCreationOptionalText,
  sanitizeCreationOptionalUuid,
} from "../mobilityCreationInput";

const brokerMock = vi.fn();
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: (...args: unknown[]) => brokerMock(...args),
}));

import { MobilityCreationService } from "../MobilityCreationService";

const QUOTE_ID = "123e4567-e89b-12d3-a456-426614174000";
const SOURCE_ID = "123e4567-e89b-12d3-a456-426614174001";

describe("portao de escrita da criacao de corrida/entrega — puros (onda47)", () => {
  it("cotacao: UUID valido passa (com trim); ausente/malformado e recusado em PT", () => {
    expect(assertValidMobilityQuoteId(QUOTE_ID)).toBe(QUOTE_ID);
    expect(assertValidMobilityQuoteId(`  ${QUOTE_ID}  `)).toBe(QUOTE_ID);
    for (const value of ["", "   ", "nao-e-uuid", null, undefined, 42]) {
      expect(() => assertValidMobilityQuoteId(value)).toThrow(
        /Cotação de preço da mobilidade inválida ou ausente/,
      );
    }
  });

  it("texto opcional: ausencia/branco viram null; trim aplicado; tipo errado e teto recusam", () => {
    expect(sanitizeCreationOptionalText(undefined, "Origem da corrida", 500)).toBeNull();
    expect(sanitizeCreationOptionalText(null, "Origem da corrida", 500)).toBeNull();
    expect(sanitizeCreationOptionalText("   ", "Origem da corrida", 500)).toBeNull();
    expect(sanitizeCreationOptionalText("  Rua A  ", "Origem da corrida", 500)).toBe("Rua A");
    expect(
      sanitizeCreationOptionalText("a".repeat(500), "Origem da corrida", 500),
    ).toHaveLength(500);
    expect(() =>
      sanitizeCreationOptionalText("a".repeat(501), "Origem da corrida", 500),
    ).toThrow(/Origem da corrida excede o limite de 500 caracteres/);
    expect(() => sanitizeCreationOptionalText(42, "Origem da corrida", 500)).toThrow(
      /Origem da corrida inválido/,
    );
  });

  it("nome de quem recebe: obrigatorio, com trim e teto de 200", () => {
    expect(requireCreationRecipientName("  Maria  ")).toBe("Maria");
    for (const value of ["", "   ", null, undefined]) {
      expect(() => requireCreationRecipientName(value)).toThrow(
        /Nome de quem recebe é obrigatório/,
      );
    }
    expect(() => requireCreationRecipientName("a".repeat(201))).toThrow(
      /Nome de quem recebe excede o limite de 200 caracteres/,
    );
  });

  it("assentos: padrao 1; inteiro de 1 a 8 passa; 0/9/fracionario/NaN/texto recusam", () => {
    expect(resolveCreationAvailableSeats(undefined)).toBe(1);
    expect(resolveCreationAvailableSeats(null)).toBe(1);
    expect(resolveCreationAvailableSeats(1)).toBe(1);
    expect(resolveCreationAvailableSeats(MOBILITY_CREATION_AVAILABLE_SEATS_MAX)).toBe(8);
    for (const value of [0, 9, 2.5, Number.NaN, "3", true]) {
      expect(() => resolveCreationAvailableSeats(value)).toThrow(
        /Assentos disponíveis devem ser um número inteiro entre 1 e 8/,
      );
    }
  });

  it("horario de saida: ausencia vira null; valido normaliza pra ISO; invalido recusa", () => {
    expect(sanitizeCreationDepartureTime(undefined)).toBeNull();
    expect(sanitizeCreationDepartureTime("")).toBeNull();
    expect(sanitizeCreationDepartureTime("2026-12-20T10:00:00.000Z")).toBe(
      "2026-12-20T10:00:00.000Z",
    );
    for (const value of ["amanha de manha", "2026-13-40T99:99:99Z", 42]) {
      expect(() => sanitizeCreationDepartureTime(value)).toThrow(/Horário de saída inválido/);
    }
  });

  it("uuid opcional, tipo de origem e tamanho do pacote: conjuntos e formato do broker", () => {
    expect(sanitizeCreationOptionalUuid(undefined, "Identificador da origem")).toBeNull();
    expect(sanitizeCreationOptionalUuid(SOURCE_ID, "Identificador da origem")).toBe(SOURCE_ID);
    expect(() => sanitizeCreationOptionalUuid("abc", "Identificador da origem")).toThrow(
      /Identificador da origem inválido/,
    );
    for (const ok of ["passenger", "business", "gastronomy", "service"]) {
      expect(assertValidDeliverySourceType(ok)).toBe(ok);
    }
    for (const bad of ["driver", "", null, undefined]) {
      expect(() => assertValidDeliverySourceType(bad)).toThrow(
        /Tipo de origem da entrega inválido/,
      );
    }
    expect(resolveCreationPackageSize(undefined)).toBe("small");
    expect(resolveCreationPackageSize("large")).toBe("large");
    expect(() => resolveCreationPackageSize("huge")).toThrow(/Tamanho do pacote inválido/);
  });
});

describe("portao de escrita da criacao — comportamento (onda47)", () => {
  beforeEach(() => {
    brokerMock.mockReset();
    brokerMock.mockResolvedValue({ success: true, ride_id: "ride-1", status: "requested" });
  });

  it("corrida valida: broker recebe so valores provados (trim, assentos, ISO)", async () => {
    await MobilityCreationService.createRide({
      priceQuoteId: QUOTE_ID,
      origin: "  Rua A  ",
      destination: "Rua B",
      observation: "  portao azul  ",
      paymentMethod: "pix",
      departureTime: "2026-12-20T10:00:00.000Z",
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    const call = brokerMock.mock.calls[0][0] as { action: string; params: Record<string, unknown> };
    expect(call.action).toBe("createRide");
    expect(call.params).toEqual({
      quoteId: QUOTE_ID,
      origin: "Rua A",
      destination: "Rua B",
      availableSeats: 1,
      observation: "portao azul",
      paymentMethod: "pix",
      departureTime: "2026-12-20T10:00:00.000Z",
    });
  });

  it("corrida suja nunca chama o broker: assentos, textos, horario e cotacao", async () => {
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID, availableSeats: 0 }),
    ).rejects.toThrow(/Assentos disponíveis/);
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID, availableSeats: Number.NaN }),
    ).rejects.toThrow(/Assentos disponíveis/);
    await expect(
      MobilityCreationService.createRide({
        priceQuoteId: QUOTE_ID,
        origin: "a".repeat(MOBILITY_CREATION_ORIGIN_MAX_LENGTH + 1),
      }),
    ).rejects.toThrow(/Origem da corrida excede o limite/);
    await expect(
      MobilityCreationService.createRide({
        priceQuoteId: QUOTE_ID,
        observation: "a".repeat(MOBILITY_CREATION_OBSERVATION_MAX_LENGTH + 1),
      }),
    ).rejects.toThrow(/Observação excede o limite/);
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: QUOTE_ID, departureTime: "depois" }),
    ).rejects.toThrow(/Horário de saída inválido/);
    await expect(
      MobilityCreationService.createRide({ priceQuoteId: "qualquer-coisa" }),
    ).rejects.toThrow(/Cotação de preço da mobilidade inválida ou ausente/);
    expect(brokerMock).not.toHaveBeenCalled();
  });

  it("entrega valida: broker recebe provados, com fallback de autorizacao pro sourceId", async () => {
    await MobilityCreationService.createDelivery({
      priceQuoteId: QUOTE_ID,
      sourceType: "passenger",
      sourceId: SOURCE_ID,
      recipientName: "  Maria  ",
      packageSize: "medium",
    });
    expect(brokerMock).toHaveBeenCalledTimes(1);
    const call = brokerMock.mock.calls[0][0] as { action: string; params: Record<string, unknown> };
    expect(call.action).toBe("createDelivery");
    expect(call.params.recipientName).toBe("Maria");
    expect(call.params.sourceId).toBe(SOURCE_ID);
    expect(call.params.authorizationSourceId).toBe(SOURCE_ID);
    expect(call.params.packageSize).toBe("medium");
  });

  it("entrega suja nunca chama o broker: nome, tipo de origem, pacote e uuid", async () => {
    const base = { priceQuoteId: QUOTE_ID, sourceType: "passenger" as const, recipientName: "Maria" };
    await expect(
      MobilityCreationService.createDelivery({ ...base, recipientName: "   " }),
    ).rejects.toThrow(/Nome de quem recebe é obrigatório/);
    await expect(
      MobilityCreationService.createDelivery({
        ...base,
        sourceType: "driver" as never,
      }),
    ).rejects.toThrow(/Tipo de origem da entrega inválido/);
    await expect(
      MobilityCreationService.createDelivery({ ...base, packageSize: "huge" as never }),
    ).rejects.toThrow(/Tamanho do pacote inválido/);
    await expect(
      MobilityCreationService.createDelivery({ ...base, sourceId: "abc" }),
    ).rejects.toThrow(/Identificador da origem inválido/);
    expect(brokerMock).not.toHaveBeenCalled();
  });
});

describe("portao de escrita da criacao — fiacao e contrato (onda47)", () => {
  it("o servico de criacao julga todos os campos antes do broker", () => {
    const source = readFileSync(
      "src/core/mobility/services/MobilityCreationService.ts",
      "utf8",
    );
    for (const judge of [
      "assertValidMobilityQuoteId(",
      "sanitizeCreationOptionalText(",
      "resolveCreationAvailableSeats(",
      "sanitizeCreationDepartureTime(",
      "requireCreationRecipientName(",
      "assertValidDeliverySourceType(",
      "resolveCreationPackageSize(",
      "sanitizeCreationOptionalUuid(",
    ]) {
      expect(source).toContain(judge);
    }
    expect(source).not.toContain("input.availableSeats ?? 1");
    expect(source).not.toContain("Server-owned mobility quote is required");
  });

  it("os limites do juiz sao os do broker vigente (mobility-create-rpc)", () => {
    const broker = readFileSync(
      "supabase/functions/mobility-create-rpc/index.ts",
      "utf8",
    ).replace(/\s+/g, " ");
    expect(broker).toContain('optionalTrimmedString(params.origin, "origin", 500)');
    expect(broker).toContain('optionalTrimmedString(params.destination, "destination", 500)');
    expect(broker).toContain('optionalTrimmedString(params.observation, "observation", 1000)');
    expect(broker).toContain('optionalTrimmedString( params.paymentMethod, "paymentMethod", 80, )');
    expect(broker).toContain('optionalInteger(params.availableSeats, "availableSeats", 1, 8)');
    expect(broker).toContain('requireTrimmedString( params.recipientName, "recipientName", 200, )');
    expect(broker).toContain('optionalTrimmedString( params.recipientPhone, "recipientPhone", 80, )');
    expect(broker).toContain('optionalTrimmedString( params.deliveryNotes, "deliveryNotes", 1000, )');
    expect(broker).toContain(
      'optionalTrimmedString( params.packageDescription, "packageDescription", 1000, )',
    );
    for (const size of ['"small"', '"medium"', '"large"']) {
      expect(broker).toContain(size);
    }
    for (const sourceType of ['"passenger"', '"business"', '"gastronomy"', '"service"']) {
      expect(broker).toContain(sourceType);
    }
  });
});
