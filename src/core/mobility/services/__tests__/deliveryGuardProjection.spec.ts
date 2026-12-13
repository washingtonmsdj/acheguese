import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { toRideDeliveryGuardContext } from "../RideRequestContractMapper";
import {
  DELIVERY_ACTION_NOT_FOUND_MESSAGE,
  DELIVERY_ACTION_WRONG_SOURCE_MESSAGE,
  resolveDeliveryActionBlock,
} from "@/core/mobility/services/deliveryActionGuard";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const queries = readProjectFile(
  "src/core/mobility/services/mobility.queries.ts",
);
const hook = readProjectFile("src/modules/mobility/hooks/useDelivery.ts");

function functionBody(source: string, name: string, nextName: string): string {
  const start = source.indexOf(name);
  const end = source.indexOf(nextName, start);
  return source.slice(start, end);
}

const row = (over: Record<string, unknown> = {}) => ({
  ride_mode: "motoboy",
  source_type: "business",
  source_id: "biz1",
  ...over,
});

describe("entregas: projecao minima do portao das acoes (mobilidade-entregas-13)", () => {
  it("converte a linha estreita com os mesmos normalizadores fail-closed do contrato", () => {
    expect(toRideDeliveryGuardContext(row())).toEqual({
      ride_mode: "motoboy",
      source_type: "business",
      source_id: "biz1",
    });
    // Modo fora do contrato -> null (nunca casa com motoboy).
    expect(
      toRideDeliveryGuardContext(row({ ride_mode: "MOTOBOY" })).ride_mode,
    ).toBeNull();
    expect(
      toRideDeliveryGuardContext(row({ ride_mode: "delivery" })).ride_mode,
    ).toBeNull();
    // Origem fora do contrato -> null (nunca casa com contexto nenhum).
    expect(
      toRideDeliveryGuardContext(row({ source_type: "delivery" })).source_type,
    ).toBeNull();
    expect(
      toRideDeliveryGuardContext(row({ source_type: null })).source_type,
    ).toBeNull();
    // source_id ausente na linha vira null, como no contrato completo.
    expect(
      toRideDeliveryGuardContext(row({ source_id: undefined })).source_id,
    ).toBeNull();
  });

  it("o portao decide igual sobre a projecao minima: libera a propria entrega e bloqueia o resto", () => {
    const ctx = (over: Record<string, unknown> = {}) =>
      toRideDeliveryGuardContext(row(over));
    expect(resolveDeliveryActionBlock(ctx(), "business", "biz1")).toBeNull();
    expect(
      resolveDeliveryActionBlock(ctx({ source_id: "outra" }), "business", "biz1"),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryActionBlock(ctx({ ride_mode: "ride" }), "business", "biz1"),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryActionBlock(
        ctx({ source_type: "gastronomy", source_id: "order1" }),
        "business",
        "biz1",
      ),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryActionBlock(ctx({ ride_mode: "MOTOBOY" }), "business", "biz1"),
    ).toBe(DELIVERY_ACTION_WRONG_SOURCE_MESSAGE);
    expect(resolveDeliveryActionBlock(null, "business", "biz1")).toBe(
      DELIVERY_ACTION_NOT_FOUND_MESSAGE,
    );
  });

  it("a consulta de guarda seleciona so modo/origem, sem o read model completo", () => {
    const body = functionBody(
      queries,
      "export async function getRideDeliveryGuardContext(",
      "export async function getRidesByPassenger(",
    );
    expect(body).toContain('.select("ride_mode, source_type, source_id")');
    expect(body).toContain('.eq("id", rideId)');
    expect(body).toContain("maybeSingle()");
    expect(body).toContain("toRideDeliveryGuardContext(data)");
    expect(body).not.toContain("RIDE_REQUEST_READ_SELECT");
    expect(body).not.toContain('select("*")');
  });

  it("guardDeliveryAction usa a projecao minima; o realtime segue com o modelo completo", () => {
    const guardBody = functionBody(
      hook,
      "const guardDeliveryAction",
      "const createDelivery",
    );
    expect(guardBody).toContain("getRideDeliveryGuardContext(rideId)");
    expect(guardBody).not.toContain("getRideById(");
    // O realtime do hook monta o estado da entrega ativa: o modelo
    // completo segue sendo o contrato dele.
    expect(hook).toContain("getRideById(event.rideId)");
  });

  it("getRideById segue existindo para os consumidores do modelo completo", () => {
    expect(queries).toContain("export async function getRideById(");
    expect(queries).toContain("toRideRequestReadModel(data)");
  });
});
