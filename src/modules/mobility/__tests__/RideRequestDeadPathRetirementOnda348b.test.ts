import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
// O pedido de corrida tem um dono só: RideRequestForm, com estado em
// useRideRequestForm. Estas peças eram do formulário paralelo.
const deadFiles = [
  "src/modules/mobility/components/TrustRideFilter.tsx",
  "src/modules/mobility/components/ride-request/AdvancedOptions.tsx",
  "src/modules/mobility/components/ride-request/RideRequestSheet.tsx",
  "src/modules/mobility/components/ride-request/RideTypeSelector.tsx",
  "src/modules/mobility/components/ride-request/TrustPreferenceChips.tsx",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

const isRuntime = (path: string) => !/\.(test|spec)\.tsx?$/.test(path);

describe("onda348b mobilidade1: um só formulário de corrida", () => {
  it("não deixa peça do formulário paralelo no repositório", () => {
    for (const file of deadFiles) {
      expect(existsSync(resolve(root, file)), file).toBe(false);
    }
  });

  it("o modal só abre o formulário único", () => {
    const modal = readFileSync(
      resolve(root, "src/modules/mobility/components/CreateRideModal.tsx"),
      "utf8",
    );
    expect(modal).toContain("<RideRequestForm");
    expect(modal).not.toContain("<form");
    const offenders = sourceFiles(resolve(root, "src"))
      .filter(isRuntime)
      .filter((path) =>
        /TrustPreferenceChips|RideRequestSheet|TrustRideFilter/.test(
          readFileSync(path, "utf8"),
        ),
      );
    expect(offenders).toEqual([]);
  });

  it("TrustPreference tem uma única definição", () => {
    const definitions = sourceFiles(resolve(root, "src/modules/mobility"))
      .filter(isRuntime)
      .filter((path) =>
        /export type TrustPreference\s*=/.test(readFileSync(path, "utf8")),
      )
      .map((path) => path.slice(root.length + 1));
    expect(definitions).toEqual(["src/modules/mobility/hooks/useRideRequestForm.ts"]);
  });
});
