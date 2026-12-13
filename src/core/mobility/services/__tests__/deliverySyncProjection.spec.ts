import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

const reader = readProjectFile(
  "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
);
const linkService = readProjectFile(
  "src/core/mobility/delivery/services/OrderDeliveryLinkService.ts",
);

function methodBody(source: string, name: string, nextName: string): string {
  const start = source.indexOf(name);
  const end = source.indexOf(nextName, start);
  return source.slice(start, end);
}

function listProductionFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules") continue;
      out.push(...listProductionFiles(full));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".spec.ts") &&
      !entry.endsWith(".spec.tsx") &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("entregas: projecao minima do sync pedido<->entrega (mobilidade-entregas-14)", () => {
  it("getByRideId tem um unico consumidor de producao: o sync", () => {
    const consumers = listProductionFiles(resolve(process.cwd(), "src"))
      .filter((file) => readFileSync(file, "utf8").includes("getByRideId("))
      .map((file) => file.replace(`${process.cwd()}/`, ""))
      .sort();
    expect(consumers).toEqual([
      "src/core/mobility/delivery/services/OrderDeliveryLinkReadService.ts",
      "src/core/mobility/delivery/services/OrderDeliveryLinkService.ts",
    ]);
    // E dentro do servico de vinculo, so o sync chama.
    const syncBody = methodBody(
      linkService,
      "static async syncRideStatusToOrder(",
      "private static resolveTransitionPath(",
    );
    expect(syncBody).toContain(
      "OrderDeliveryLinkReadService.getByRideId(params.rideId)",
    );
  });

  it("a projecao do sync tem exatamente os 10 campos que o sync consome", () => {
    const typeStart = reader.indexOf("export type OrderDeliverySyncRide =");
    const typeEnd = reader.indexOf(";", typeStart);
    const typeBody = reader.slice(typeStart, typeEnd);
    for (const field of [
      '"id"',
      '"status"',
      '"source_type"',
      '"source_id"',
      '"ride_mode"',
      '"passenger_profile_id"',
      '"driver_profile_id"',
      '"proof_of_delivery"',
      '"final_price"',
      '"suggested_price"',
    ]) {
      expect(typeBody).toContain(field);
    }
    // Enderecos, coordenadas e carimbo de criacao sao da tela de
    // tracking (leitura por pedido), nao do sync.
    for (const field of [
      '"origin"',
      '"destination"',
      '"origin_lat"',
      '"origin_lng"',
      '"destination_lat"',
      '"destination_lng"',
      '"created_at"',
    ]) {
      expect(typeBody).not.toContain(field);
    }
  });

  it("getByRideId seleciona a projecao do sync, nao a projecao de tracking", () => {
    const body = methodBody(
      reader,
      "static async getByRideId(",
      "static async getOrderIdByRideId(",
    );
    expect(body).toContain(".select(ORDER_DELIVERY_SYNC_SELECT)");
    expect(body).not.toContain("ORDER_DELIVERY_LINK_SELECT");
    expect(body).toContain("Promise<OrderDeliverySyncRide | null>");
    const selectStart = reader.indexOf("const ORDER_DELIVERY_SYNC_SELECT =");
    const selectEnd = reader.indexOf(";", selectStart);
    const selectBody = reader.slice(selectStart, selectEnd);
    expect(selectBody).toContain("proof_of_delivery");
    expect(selectBody).not.toContain("origin_lat");
    expect(selectBody).not.toContain("destination");
    expect(selectBody).not.toContain("created_at");
  });

  it("a leitura por pedido segue com a projecao completa de tracking", () => {
    const body = methodBody(
      reader,
      "static async getLatestByOrderId(",
      "static async getLatestPricingByOrderId(",
    );
    expect(body).toContain(".select(ORDER_DELIVERY_LINK_SELECT)");
    const selectStart = reader.indexOf("const ORDER_DELIVERY_LINK_SELECT =");
    const selectEnd = reader.indexOf(";", selectStart);
    const selectBody = reader.slice(selectStart, selectEnd);
    for (const field of [
      "origin",
      "destination",
      "origin_lat",
      "destination_lng",
      "created_at",
    ]) {
      expect(selectBody).toContain(field);
    }
  });

  it("o sync segue consumindo prova, precos e perfis da projecao estreita", () => {
    expect(linkService).toContain("type OrderDeliverySyncRide");
    const syncBody = methodBody(
      linkService,
      "static async syncRideStatusToOrder(",
      "private static resolveTransitionPath(",
    );
    expect(syncBody).toContain("ride.proof_of_delivery");
    expect(syncBody).toContain("ride.driver_profile_id");
    expect(syncBody).toContain("ride.passenger_profile_id");
    const snapshotBody = methodBody(
      linkService,
      "private static async persistDeliveryFinancialSnapshot(",
      "\n}\n",
    );
    expect(snapshotBody).toContain("params.ride.final_price");
    expect(snapshotBody).toContain("params.ride.suggested_price");
  });
});
