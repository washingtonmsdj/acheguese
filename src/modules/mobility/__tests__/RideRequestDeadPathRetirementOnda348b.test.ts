import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const deadFiles = [
  "src/modules/mobility/components/ride-request/AddressInput.tsx",
  "src/modules/mobility/components/ride-request/AdvancedOptions.tsx",
  "src/modules/mobility/components/ride-request/RideRequestForm.tsx",
  "src/modules/mobility/components/ride-request/RideRequestSheet.tsx",
  "src/modules/mobility/components/ride-request/RideTypeSelector.tsx",
  "src/modules/mobility/components/ride-request/TrustPreferenceChips.tsx",
  "src/modules/mobility/components/ride-request/index.ts",
  "src/modules/mobility/hooks/useRideRequestForm.ts",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

describe("onda348b mobilidade1: caminho morto ride-request aposentado", () => {
  it("remove o formulário paralelo sem consumidor vivo (promessa 'apenas verificados/só vizinhos' sem dispatch)", () => {
    for (const file of deadFiles) {
      expect(existsSync(resolve(root, file)), file).toBe(false);
    }
  });

  it("nenhum arquivo vivo importa o caminho aposentado", () => {
    const offenders = sourceFiles(resolve(root, "src"))
      .filter((path) => !path.endsWith("RideRequestDeadPathRetirementOnda348b.test.ts"))
      .filter((path) =>
        /components\/ride-request|hooks\/useRideRequestForm|TrustPreferenceChips|RideRequestSheet/.test(
          readFileSync(path, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("TrustPreference tem uma única definição (SSOT do caminho vivo)", () => {
    const definitions = sourceFiles(resolve(root, "src/modules/mobility"))
      .filter((path) => !path.endsWith("RideRequestDeadPathRetirementOnda348b.test.ts"))
      .filter((path) =>
        /export type TrustPreference\s*=/.test(readFileSync(path, "utf8")),
      )
      .map((path) => path.slice(root.length + 1));
    expect(definitions).toEqual([
      "src/modules/mobility/components/TrustRideFilter.tsx",
    ]);
  });
});
