import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CANONICAL_TEST_DIRECTORIES = [
  "architecture",
  "e2e",
  "integration",
  "operational",
  "regression",
  "security",
] as const;

/**
 * A raiz de tests/ é a casa canônica da suíte SSOT transversal
 * (contratos visuais/de fronteira que cruzam módulos), executada por
 * `npm run test:ssot` (glob tests/ssot-*.test.ts) e pelo job Runtime
 * Tests do CI. Nenhum outro teste pode viver na raiz: teste novo da
 * suíte entra nesta lista no mesmo PR, e qualquer arquivo fora do
 * padrão ssot-*.test.ts reprova aqui.
 */
const CANONICAL_ROOT_SSOT_TESTS = [
  "ssot-account-settings-visual.test.ts",
  "ssot-ai-search-visual.test.ts",
  "ssot-assisted-search-visual.test.ts",
  "ssot-auth-journey-visual.test.ts",
  "ssot-auth-login-visual.test.ts",
  "ssot-auth-signup-visual.test.ts",
  "ssot-authenticated-release-messaging.test.ts",
  "ssot-authenticated-release-public-env.test.ts",
  "ssot-business-authorization-map.test.ts",
  "ssot-business-detail-visual.test.ts",
  "ssot-business-e2e-broker-cleanup.test.ts",
  "ssot-business-e2e-semantic-locators.test.ts",
  "ssot-community-alert-visual.test.ts",
  "ssot-education-pipeline-visual.test.ts",
  "ssot-jobs-territory-boundary-visual.test.ts",
  "ssot-main-landmark-ownership.test.ts",
  "ssot-notifications-mutation-feedback.test.ts",
  "ssot-notifications-status-visual.test.ts",
  "ssot-public-info-shell.test.ts",
  "ssot-release-provider-status-order.test.ts",
  "ssot-services-creation-chrome-visual.test.ts",
] as const;

function rootTestFiles(): string[] {
  return readdirSync("tests", { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(entry.name),
    )
    .map((entry) => entry.name)
    .sort();
}

describe("tests root layout ratchet", () => {
  it("keeps tests/ root reserved for the canonical SSOT suite", () => {
    expect(rootTestFiles()).toEqual([...CANONICAL_ROOT_SSOT_TESTS].sort());
  });

  it("keeps canonical responsibility directories present", () => {
    const directories = new Set(
      readdirSync("tests", { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );

    for (const directory of CANONICAL_TEST_DIRECTORIES) {
      expect(directories.has(directory), `${directory}/ must exist`).toBe(true);
    }
  });
});
