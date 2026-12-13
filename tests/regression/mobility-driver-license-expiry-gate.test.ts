import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const registration = read("src/core/mobility/utils/driverRegistration.ts");
const queries = read(
  "src/core/mobility/services/MobilityServiceDriverQueries.ts",
);
const availability = read(
  "src/core/mobility/services/DriverAvailabilityService.ts",
);
const dispatch = read("src/core/mobility/core/RideDispatchService.ts");
const offers = read("src/core/mobility/services/MobilityOfferService.ts");
const edge = read("supabase/functions/mobility-rpc/index.ts");

const availabilityHandler = edge.slice(
  edge.indexOf("async function handleUpdateDriverAvailability("),
  edge.indexOf("async function handleUpdateDriverLocation("),
);

describe("driver license expiry operational gate (motoboy onda 6)", () => {
  it("a regra de validade e uma so: cadastro e portoes usam o mesmo puro", () => {
    expect(registration).toContain(
      "export function resolveDriverLicenseExpiryState(",
    );
    // O validador do cadastro delega pro puro (sem copia inline da regra)
    expect(registration).toContain(
      "const expiryState = resolveDriverLicenseExpiryState(input.licenseExpiry);",
    );
    expect(registration).not.toContain("new Date(`${input.licenseExpiry}T00:00:00`)");
    // Ausente/ilegivel nunca e valido
    expect(registration).toContain('return "missing";');
    expect(registration).toContain('return "invalid";');
  });

  it("o funil de capabilities le license_expiry e deriva a validade atual", () => {
    expect(queries).toContain(
      '"is_verified, subscription_active, can_do_delivery, can_do_rides, license_expiry"',
    );
    expect(queries).toContain("license_currently_valid:");
    expect(queries).toContain(
      'resolveDriverLicenseExpiryState(query.data.license_expiry) === "valid"',
    );
  });

  it("ficar online/disponivel bloqueia com CNH vencida ou ilegivel", () => {
    const blockReason = availability.slice(
      availability.indexOf("private static async getOperationalBlockReason("),
      availability.indexOf("static async goOnline("),
    );
    // A conferencia vem depois do is_verified: e uma camada a mais, nao troca
    expect(blockReason.indexOf("is_verified !== true")).toBeLessThan(
      blockReason.indexOf("resolveDriverLicenseExpiryState("),
    );
    expect(blockReason).toContain(
      "'CNH vencida. Atualize a validade da CNH para voltar a operar.'",
    );
    expect(blockReason).toContain(
      "'Validade da CNH nao confere. Atualize os dados da CNH para operar.'",
    );
  });

  it("aceitar corrida e elegibilidade de oferta tambem conferem a validade", () => {
    expect(dispatch).toContain(
      "capabilities.license_currently_valid !== true ||",
    );
    expect(offers).toContain("if (!driverData.license_currently_valid) {");
    expect(offers).toContain("'Driver license expired or missing'");
  });

  it("a edge confere a validade antes da RPC nas acoes que operam", () => {
    expect(edge).toContain("function isDriverLicenseExpiryCurrent(");
    expect(edge).toContain("async function requireCurrentDriverLicense(");
    expect(availabilityHandler).toContain(
      'availabilityAction === "go_online" ||',
    );
    expect(availabilityHandler).toContain(
      'availabilityAction === "set_available"',
    );
    // A conferencia acontece antes de chamar a RPC de disponibilidade
    expect(
      availabilityHandler.indexOf("await requireCurrentDriverLicense("),
    ).toBeLessThan(
      availabilityHandler.indexOf('"mobility_update_driver_availability"'),
    );
    expect(edge).toContain('"Driver license expired or missing"');
  });
});
