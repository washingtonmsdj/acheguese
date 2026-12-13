import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

describe("G140 passenger search snapshot boundary", () => {
  const rideReads = readProjectFile(
    "src/core/mobility/services/mobility.ride-read-queries.ts",
  );
  const runtime = readProjectFile(
    "src/core/mobility/services/MobilityRuntimeService.ts",
  );
  const facade = readProjectFile(
    "src/core/mobility/services/MobilityService.ts",
  );
  const snapshot = readProjectFile(
    "src/core/mobility/services/RideSearchSnapshotReadModel.ts",
  );

  it("uses a dedicated bounded projection on the canonical ride query owner", () => {
    const start = rideReads.indexOf("export async function getRideWithAddresses(");
    const end = rideReads.indexOf("export async function getRideBasicInfo(", start);
    const method = rideReads.slice(start, end);

    expect(method).toContain("Promise<RideSearchSnapshotRow | null>");
    expect(method).toContain(".from<RideSearchSnapshotRow>(\"ride_requests\")");
    expect(method).toContain(".select(RIDE_SEARCH_SNAPSHOT_SELECT)");
    expect(method).not.toContain("*,");
    expect(method).not.toContain('select("*")');
  });

  it("keeps the compatibility surface as delegation only on the facade", () => {
    // Onda 22: a versão anterior desta trava exigia um método de
    // compatibilidade `getRideWithAddresses` no MobilityRuntimeService
    // delegando pra `readRideSearchSnapshot` — essa superfície nunca
    // existiu: o runtime é o serviço de escrita/operação do motorista,
    // `readRideSearchSnapshot` não existe no código e nenhum consumidor
    // chama o runtime pra essa leitura (a página importa direto do dono
    // canônico). A delegação real é a da facade, por atribuição pura.
    // A trava passa a julgar a superfície que existe — e a proibir que
    // nasça um segundo dono da leitura no runtime.
    expect(facade).toContain(
      "static getRideWithAddresses = MobilityQueries.getRideWithAddresses;",
    );
    expect(runtime).not.toContain("getRideWithAddresses");
    expect(runtime).not.toContain("RIDE_SEARCH_SNAPSHOT_SELECT");
  });

  it("limits the snapshot to route presentation, lifecycle and offered price", () => {
    for (const required of [
      "id,",
      "status,",
      "suggested_price,",
      "pickup_address:addresses!pickup_address_id",
      "dropoff_address:addresses!dropoff_address_id",
      "pickup_location:locations!pickup_location_id",
      "dropoff_location:locations!dropoff_location_id",
    ]) {
      expect(snapshot).toContain(required);
    }

    for (const forbidden of [
      "passenger_profile_id",
      "driver_profile_id",
      "recipient_name",
      "recipient_phone",
      "delivery_notes",
      "proof_of_delivery",
      "final_price",
      "observation",
      "payment_method",
    ]) {
      expect(snapshot).not.toContain(forbidden);
    }
  });
});
