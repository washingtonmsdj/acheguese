import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SELF = "tests/architecture/retired-orphans-onda292b.test.ts";

// Onda 292B, legados lote 11: órfãos provados por import graph (base
// efaa193 + lotes 1-10 aplicados em ordem): zero importador (vivo, teste
// ou barrel) e zero referência de path em src/tests/tools. Duplicatas do
// canônico: ProfilePermissions/ProfileStatus (contracts/ProfileRuntime
// Contracts + ProfileModerationState), useEmergencyAlert (useEmergency
// Alerts no barrel), shims classifieds statuses/AdminVagasService (core),
// carousel sem consumidor (embla-carousel-react removido do package.json).
// delivery-ssot religado aos owners core vivos; teste do adapter apagado
// junto do adapter. EmailLogsPage/WorkOpportunities e superfícies
// pausadas com decisão do dono intactas. Não ressuscitar sem consumidor.
const retired = [
  "src/core/mobility/delivery/order/adapters/BusinessServiceOrderOriginAdapter.ts",
  "src/core/mobility/delivery/runtime.ts",
  "src/modules/mobility/delivery/order/adapters/BusinessServiceOrderOriginAdapter.test.ts",
  "src/core/profiles/domain/ProfilePermissions.ts",
  "src/core/profiles/domain/ProfileStatus.ts",
  "src/shared/components/ui/carousel.tsx",
  "src/core/location/hooks/useGeolocation.ts",
  "src/core/safety/hooks/useEmergencyAlert.ts",
  "src/core/business/constants/statuses.ts",
  "src/core/admin/config/identifiers.ts",
  "src/core/safety/constants/status.ts",
  "src/modules/classifieds/constants/statuses.ts",
  "src/modules/classifieds/jobs/services/AdminVagasService.ts",
  "src/shared/types/business.ts",
  "src/shared/types/community.ts",
];

function walk(dir: string): string[] {
  if (!existsSync(join(ROOT, dir))) return [];
  return readdirSync(join(ROOT, dir)).flatMap((entry) => {
    const full = `${dir}/${entry}`;
    if (statSync(join(ROOT, full)).isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe("retired orphans onda 292B legados lote 11", () => {
  it("keeps every retired orphan physically absent", () => {
    for (const file of retired) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("keeps no import or path-string reference to retired orphans", () => {
    const sources = [...walk("src"), ...walk("tests")].filter(
      (file) =>
        file !== SELF &&
        !/^tests\/architecture\/.*(?:retired|orphan).*\.test\.ts$/.test(file),
    );
    for (const file of sources) {
      const content = readFileSync(join(ROOT, file), "utf8");
      for (const target of retired) {
        expect(content.includes(target), `${file} -> ${target}`).toBe(false);
      }
    }
  });

  it("keeps canonical owners of the retired duplicates present", () => {
    for (const canonical of [
      "src/core/profiles/contracts/ProfileRuntimeContracts.ts",
      "src/core/profiles/domain/ProfileModerationState.ts",
      "src/core/safety/hooks/useEmergencyAlerts.ts",
      "src/core/classifieds/constants/statuses.ts",
      "src/core/admin/services/AdminVagasService.ts",
      "src/core/mobility/delivery/logistics/FinancialStatusStateMachine.ts",
    ]) {
      expect(existsSync(join(ROOT, canonical)), canonical).toBe(true);
    }
  });
});
