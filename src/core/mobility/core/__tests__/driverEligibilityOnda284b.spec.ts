import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolveDriverEligibilityBlocks } from "../driverEligibilityPolicy";

// Onda 284B (mobilidade pausada, prontidao): elegibilidade no cliente era
// fail-open so para corridas — can_do_rides null/desconhecido passava nos
// tres portoes (aceite exclusivo, aceite de oferta, go-online) enquanto
// can_do_delivery exigia === true, e suspensao nao lida virava "nao
// suspenso". Capacidade so existe provada (=== true); suspensao so esta
// afastada provada (=== false). Desconhecido bloqueia, nunca habilita.
const proven = {
  is_verified: true,
  is_suspended: false,
  subscription_active: true,
  can_do_delivery: true,
  can_do_rides: true,
  license_currently_valid: true,
};

describe("driverEligibilityPolicy (onda284b)", () => {
  it("tudo provado nao bloqueia, nos dois modos", () => {
    expect(resolveDriverEligibilityBlocks(proven, { mode: "ride" })).toEqual([]);
    expect(resolveDriverEligibilityBlocks(proven, { mode: "motoboy" })).toEqual([]);
  });

  it("can_do_rides desconhecido bloqueia corrida como can_do_delivery bloqueia entrega", () => {
    for (const unknown of [null, undefined]) {
      expect(
        resolveDriverEligibilityBlocks(
          { ...proven, can_do_rides: unknown },
          { mode: "ride" },
        ),
      ).toEqual(["cannot_do_rides"]);
      expect(
        resolveDriverEligibilityBlocks(
          { ...proven, can_do_delivery: unknown },
          { mode: "motoboy" },
        ),
      ).toEqual(["cannot_do_delivery"]);
    }
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, can_do_rides: false },
        { mode: "ride" },
      ),
    ).toEqual(["cannot_do_rides"]);
    // Capacidade do outro modo nao vaza: motoboy sem can_do_rides opera.
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, can_do_rides: null },
        { mode: "motoboy" },
      ),
    ).toEqual([]);
  });

  it("suspensao desconhecida bloqueia; suspenso bloqueia; so false libera", () => {
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_suspended: null },
        { mode: "ride" },
      ),
    ).toEqual(["suspension_unknown"]);
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_suspended: undefined },
        { mode: "ride" },
      ),
    ).toEqual(["suspension_unknown"]);
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_suspended: true },
        { mode: "ride" },
      ),
    ).toEqual(["suspended"]);
  });

  it("verificacao, CNH e assinatura desconhecidas bloqueiam; flags de config dispensam so o seu item", () => {
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_verified: null },
        { mode: "ride" },
      ),
    ).toEqual(["not_verified"]);
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, license_currently_valid: null },
        { mode: "ride" },
      ),
    ).toEqual(["license_not_valid"]);
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, subscription_active: null },
        { mode: "ride" },
      ),
    ).toEqual(["subscription_inactive"]);
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_verified: null, subscription_active: null },
        { mode: "ride", requiresVerification: false, requiresSubscription: false },
      ),
    ).toEqual([]);
    // Dispensar verificacao/assinatura nunca dispensa suspensao nem capacidade.
    expect(
      resolveDriverEligibilityBlocks(
        { ...proven, is_suspended: null, can_do_rides: null },
        { mode: "ride", requiresVerification: false, requiresSubscription: false },
      ),
    ).toEqual(["suspension_unknown", "cannot_do_rides"]);
  });

  it("sem modo nao inventa capacidade, mas mantem os demais portoes", () => {
    expect(
      resolveDriverEligibilityBlocks({ ...proven, can_do_rides: null, can_do_delivery: null }),
    ).toEqual([]);
    expect(resolveDriverEligibilityBlocks({})).toEqual([
      "suspension_unknown",
      "not_verified",
      "license_not_valid",
      "subscription_inactive",
    ]);
  });
});

describe("fiacao dos portoes (onda284b)", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8");

  it("nenhum portao trata can_do_rides desconhecido como habilitado", () => {
    for (const path of [
      "../RideDispatchService.ts",
      "../../services/DriverAvailabilityService.ts",
      "../../services/MobilityOfferService.ts",
      "../../hooks/useDriverDashboardBase.ts",
      "../../components/driver/DriverAvailabilityLayout.tsx",
      "../../components/driver/DriverProfileLayout.tsx",
    ]) {
      const source = read(path);
      expect(source, path).not.toContain("can_do_rides !== false");
      expect(source, path).not.toContain("can_do_rides === false ?");
    }
    for (const path of [
      "../RideDispatchService.ts",
      "../../services/DriverAvailabilityService.ts",
      "../../services/MobilityOfferService.ts",
    ]) {
      expect(read(path), path).toContain("resolveDriverEligibilityBlocks");
    }
  });

  it("erro no aceite de oferta nao afirma que outro motorista aceitou", () => {
    const source = read("../../services/MobilityOfferService.ts");
    const catchBlock = source.slice(source.indexOf("MobilityOfferService.acceptOffer"));
    expect(catchBlock).not.toContain("reason: 'already_accepted'");
  });

  it("perfil nao lido nao vira nao-suspenso na fonte de capacidades", () => {
    const source = read("../../services/MobilityServiceDriverQueries.ts");
    expect(source).toMatch(/profile\s*\?\s*isProfileSuspended/);
  });
});
