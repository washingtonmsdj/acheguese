import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const reader = readProjectFile(
  "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
);
const trackingCard = readProjectFile(
  "src/modules/business/gastronomy/components/orders/OrderTrackingCard.tsx",
);
const trackingSurface = readProjectFile(
  "src/modules/business/gastronomy/pages/OrderTrackingSurface.tsx",
);

function methodBody(source: string, name: string, nextName: string): string {
  const start = source.indexOf(name);
  const end = source.indexOf(nextName, start);
  return source.slice(start, end);
}

function block(source: string, startMarker: string): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(";", start);
  return source.slice(start, end);
}

const COORDS = ["origin_lat", "origin_lng", "destination_lat", "destination_lng"];

describe("entregas: projecao de tracking do vinculo (mobilidade-entregas-15)", () => {
  it("as coordenadas TEM leitor de producao: o mapa de tracking da gastronomia", () => {
    // A hipotese registrada na onda 14 ("coordenadas sem leitor, so
    // fixtures") esta errada: as duas superficies de tracking da
    // gastronomia leem as 4 coordenadas do snapshot e alimentam o
    // RideTrackingMap. Estreitar a projecao nelas quebraria o mapa
    // (hasRouteCoordinates nunca seria true).
    for (const surface of [trackingCard, trackingSurface]) {
      expect(surface).toContain("RideTrackingMap");
      for (const field of COORDS) {
        expect(surface).toContain(`rideRequest.${field}`);
        expect(surface).toMatch(
          new RegExp(`typeof rideRequest\\??\\.${field} === "number"`),
        );
      }
    }
    expect(trackingCard).toContain("hasRouteCoordinates");
    expect(trackingSurface).toContain("hasRouteCoordinates");
  });

  it("a projecao de tracking tem exatamente os 14 campos com leitor", () => {
    const typeBody = block(reader, "export type OrderDeliveryLinkRide =");
    const selectBody = block(reader, "const ORDER_DELIVERY_LINK_SELECT =");
    for (const field of [
      "id",
      "status",
      "ride_mode",
      "driver_profile_id",
      "origin",
      "destination",
      ...COORDS,
      "proof_of_delivery",
      "final_price",
      "suggested_price",
      "created_at",
    ]) {
      expect(typeBody).toContain(`"${field}"`);
      expect(selectBody).toContain(field);
    }
  });

  it("source_type, source_id e passenger_profile_id saem da projecao de tracking", () => {
    // Nenhum consumidor do snapshot (hooks, view, card de empresa,
    // superficies da gastronomia) le esses 3 campos do objeto: eles
    // sao filtro da consulta (source) e identificador do cliente
    // (passenger) — a fronteira ja declara que exclui dados do
    // destinatario. Quem precisa deles e o sync, na projecao dele.
    const typeBody = block(reader, "export type OrderDeliveryLinkRide =");
    const selectBody = block(reader, "const ORDER_DELIVERY_LINK_SELECT =");
    for (const field of ["source_type", "source_id", "passenger_profile_id"]) {
      expect(typeBody).not.toContain(`"${field}"`);
      expect(selectBody).not.toContain(field);
    }
    // Os filtros da consulta seguem: filtrar nao exige selecionar.
    const body = methodBody(
      reader,
      "static async getLatestByOrderId(",
      "static async getLatestPricingByOrderId(",
    );
    expect(body).toContain('.in("source_type"');
    expect(body).toContain('.eq("source_id", orderId)');
    expect(body).toContain('.eq("ride_mode", "motoboy")');
  });

  it("a projecao do sync segue com os 3 campos (consumidor real)", () => {
    const syncType = block(reader, "export type OrderDeliverySyncRide =");
    const syncSelect = block(reader, "const ORDER_DELIVERY_SYNC_SELECT =");
    for (const field of ["source_type", "source_id", "passenger_profile_id"]) {
      expect(syncType).toContain(`"${field}"`);
      expect(syncSelect).toContain(field);
    }
  });

  it("nenhum arquivo da cadeia de tracking le passenger_profile_id do snapshot", () => {
    for (const path of [
      "src/core/mobility/delivery/services/orderDeliveryTrackingView.ts",
      "src/modules/business/gastronomy/hooks/useOrderTracking.ts",
      "src/modules/mobility/hooks/useBusinessOrderDeliveryTracking.ts",
      "src/modules/mobility/components/BusinessOrderDeliveryTrackingCard.tsx",
      "src/modules/business/gastronomy/components/orders/OrderTrackingCard.tsx",
      "src/modules/business/gastronomy/pages/OrderTrackingSurface.tsx",
    ]) {
      expect(readProjectFile(path)).not.toContain(".passenger_profile_id");
    }
  });
});
