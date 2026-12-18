import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpeningHoursService } from "@/core/business/services/OpeningHoursService";
import { getOpeningStatus } from "@/core/business/utils/openingHoursHelpers";
import { computeGastronomyOpeningStatus } from "../useGastronomyOpeningStatus";
import type { GastronomyBusiness } from "../../types";

// Onda 22 (Gastronomia C): tri-estado restante. O SSOT ja tinha
// resolveOpenNow boolean|null (onda 20) e a presentation propagava
// (onda 21), mas getOpeningStatus/OpeningHoursService apagavam o
// desconhecido em isOpen/is_open=false e as superficies gastronomicas
// (hook detalhe, GastronomyCard, menu/FoodItemCard, useBusinessStatus
// via RPC) afirmavam "Fechado" p/ sem-horario/erro/loading; o marcador
// hero mapeava desconhecido p/ inactive. Regra continua numa camada so
// (helper SSOT cliente; RPC SQL p/ useBusinessStatus): consumidor so
// exibe true/false/null, sem reimplementar horario.
const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../../../..");
const read = (path: string) => readFileSync(resolve(repoRoot, path), "utf8");

function business(horario: unknown): GastronomyBusiness {
  return { horario_funcionamento: horario } as GastronomyBusiness;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("tri-estado horario gastronomia (onda 22)", () => {
  it("SSOT/servico: desconhecido e null, semana declarada e false", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0)); // segunda 12:00
    expect(getOpeningStatus(undefined).isOpen).toBeNull();
    expect(getOpeningStatus({}).isOpen).toBeNull();
    expect(
      getOpeningStatus({ terca: { open: "09:00", close: "18:00" } }).isOpen,
    ).toBe(false);
    expect(OpeningHoursService.calculateStatus(null)).toEqual({
      state: "unknown",
      is_open: null,
      status_text: "Horário não informado",
    });
    expect(
      OpeningHoursService.calculateStatus({
        segunda: { open: "09:00", close: "09:00" },
      }).is_open,
    ).toBeNull();
  });

  it("hook detalhe: sem horario e null/cinza, nunca fechado/vermelho", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 8, 28, 12, 0, 0));
    expect(computeGastronomyOpeningStatus(business(undefined))).toEqual({
      isOpen: null,
      statusText: "Horário não informado",
      dotColor: "gray",
      closingTime: null,
    });
    const open = computeGastronomyOpeningStatus(
      business({ segunda: { open: "09:00", close: "18:00" } }),
    );
    expect(open.isOpen).toBe(true);
    expect(open.dotColor).toBe("green");
    const closed = computeGastronomyOpeningStatus(
      business({ segunda: { open: "18:00", close: "23:00" } }),
    );
    expect(closed.isOpen).toBe(false);
    expect(closed.dotColor).toBe("yellow");
  });

  it("superficies nao apagam null: card, menu, badge RPC, marcador hero", () => {
    const card = read(
      "src/modules/business/gastronomy/components/GastronomyCard.tsx",
    );
    expect(card).toContain("isOpen: boolean | null");
    expect(card).toContain("status.isOpen === null");

    const menuType = read("src/core/business/types/gastronomyMenu.ts");
    expect(menuType).toContain("business_is_open: boolean | null");
    const foodItem = read(
      "src/modules/business/gastronomy/components/FoodItemCard.tsx",
    );
    expect(foodItem).toContain("business_is_open === null");

    const hook = read(
      "src/modules/business/gastronomy/hooks/useBusinessStatus.ts",
    );
    expect(hook).toContain("status?.isOpen ?? null");
    expect(hook).not.toContain("?? false");
    const badge = read(
      "src/modules/business/gastronomy/components/hours/BusinessStatusBadge.tsx",
    );
    expect(badge).toContain("isOpen === null");
    expect(badge).toContain("Status indisponível");

    const hero = read(
      "src/app/features/business-landing/sections/EmpresasHeroSection.tsx",
    );
    // Marcador do hero: status é da entidade publicada (active), nunca
    // derivado do horário — fechado/desconhecido não vira inactive.
    expect(hero).toContain("buildHeroBusinessMarker");
    expect(hero).not.toContain('business.isOpen ? "active" : "inactive"');
    const presentation = read(
      "src/app/features/business-landing/utils/presentation.ts",
    );
    // Status da entidade publicada vem do SSOT, nunca literal repetido.
    expect(presentation).toContain("status: PUBLIC_BUSINESS_STATUS");
    expect(presentation).not.toContain('status: "active"');
    const neighborhood = read("src/core/business/components/NeighborhoodMap.tsx");
    expect(neighborhood).toContain("isOpen?: boolean | null");
    expect(neighborhood).toContain("'pending'");
  });
});
