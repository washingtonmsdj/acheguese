import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Business as CoreBusiness } from "@/core/business/types/Business";
import { normalizeRealBusinessEntry } from "./presentation";

// Onda 21 (Gastronomia C): presentation apagava o desconhecido —
// isOpen boolean false p/ sem horario, e as superficies recuperavam
// via statusText.includes("inform"), enquanto os cards afirmavam
// "Fechado" em vermelho. Tri-estado do SSOT (resolveOpenNow, onda 20):
// null = horario nao informado, nunca "Fechado".
// E a copia morta shared/utils/businessHours (string livre, zero
// consumidores, isOpenNow fail-open com return true final) sai do
// barrel compartilhado.
const currentDir = resolve(fileURLToPath(import.meta.url), "..");
const repoRoot = resolve(currentDir, "../../../../..");

function entry(horario?: CoreBusiness["horario_funcionamento"]) {
  return normalizeRealBusinessEntry({
    id: "b1",
    name: "Loja",
    category: "Restaurantes",
    horario_funcionamento: horario,
  } as unknown as CoreBusiness);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("presentation open status tri-state (onda 21)", () => {
  it("unknown hours are null, never affirmed closed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda
    expect(entry(undefined).isOpen).toBeNull();
    expect(entry(undefined).statusText).toBeUndefined();
    expect(entry({}).isOpen).toBeNull();
    expect(
      entry({ segunda: { open: "09:00", close: "09:00" } }).isOpen,
    ).toBeNull();
  });

  it("declared week: absent day is closed, open/overnight are true", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda 12:00
    const closedToday = entry({ terca: { open: "09:00", close: "18:00" } });
    expect(closedToday.isOpen).toBe(false);
    expect(closedToday.statusText).not.toContain("inform");

    const open = entry({ segunda: { open: "09:00", close: "18:00" } });
    expect(open.isOpen).toBe(true);
    expect(open.statusText).toBe("Fecha às 18:00");

    vi.setSystemTime(new Date(2026, 8, 28, 1, 0, 0)); // segunda 01:00
    expect(
      entry({ domingo: { open: "18:00", close: "02:00" } }).isOpen,
    ).toBe(true);
  });

  it("surfaces consume the tri-state, not statusText substring", () => {
    for (const file of [
      "src/app/features/business-landing/pages/TerritoryBusinessDirectory.tsx",
      "src/app/pages/TerritoryPortalPage.tsx",
    ]) {
      const source = readFileSync(resolve(repoRoot, file), "utf8");
      expect(source).not.toContain('includes("inform")');
      expect(source).toContain("isOpen === null");
    }
    const presentation = readFileSync(
      resolve(
        repoRoot,
        "src/app/features/business-landing/utils/presentation.ts",
      ),
      "utf8",
    );
    expect(presentation).toContain("resolveOpenNow");
  });

  it("dead free-string businessHours copy stays removed", () => {
    expect(
      existsSync(resolve(repoRoot, "src/shared/utils/businessHours.ts")),
    ).toBe(false);
    const barrel = readFileSync(
      resolve(repoRoot, "src/shared/utils/index.ts"),
      "utf8",
    );
    expect(barrel).not.toContain("businessHours");
  });
});
