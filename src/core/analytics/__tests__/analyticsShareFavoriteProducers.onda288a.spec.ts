import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc, from: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { AnalyticsService } from "../AnalyticsService";
import { resetAnalyticsTrackingBreakerForTests } from "../analyticsTrackingBreaker";

/**
 * Onda 288A — os eventos `share`/`favorite_added`/`favorite_removed`
 * existiam no tipo e nas métricas da Central (Compartilhamentos/
 * Favoritos), mas nenhum produtor os emitia: as métricas eram sempre 0.
 * Os wrappers SSOT `trackShare`/`trackFavorite` passam a ser chamados
 * pelas superfícies de Empresas somente após sucesso real.
 */

const BUSINESS_ID = "00000000-0000-4000-8000-000000000001";

function readPage(name: string): string {
  return readFileSync(resolve(process.cwd(), "src/app/pages", name), "utf8");
}

describe("AnalyticsService.trackShare/trackFavorite (onda 288A)", () => {
  beforeEach(() => {
    resetAnalyticsTrackingBreakerForTests();
    rpc.mockReset();
    rpc.mockResolvedValue({ data: "event-id", error: null });
  });

  it("trackShare emite event_type share para a empresa", async () => {
    await AnalyticsService.trackShare(BUSINESS_ID);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "track_analytics_event",
      expect.objectContaining({
        p_entity_type: "business",
        p_entity_id: BUSINESS_ID,
        p_event_type: "share",
      }),
    );
  });

  it("trackFavorite emite favorite_added/favorite_removed conforme o estado confirmado", async () => {
    await AnalyticsService.trackFavorite(BUSINESS_ID, true);
    await AnalyticsService.trackFavorite(BUSINESS_ID, false);

    expect(rpc.mock.calls.map((call) => call[1].p_event_type)).toEqual([
      "favorite_added",
      "favorite_removed",
    ]);
  });

  it("detalhe da empresa: favorito só após toggle confirmado, dono excluído", () => {
    const page = readPage("EmpresaDetailLandingPage.tsx");

    expect(page).toContain("onToggleFavorite={() => void handleToggleFavorite()}");
    expect(page).toContain("nextIsFavorite = await toggleFavorite();");
    expect(page).toContain(
      "if (nextIsFavorite === null || !institutionalBusinessDataId) return;",
    );
    expect(page).toContain("if (isBusinessOwner) return;");
    expect(page).toContain("void AnalyticsService.trackFavorite(");
    // Dono exige perfil ativo identificado: anônimo não vira "dono".
    expect(page).toContain("Boolean(activeProfile?.id) &&");
  });

  it("detalhe da empresa: share só após share concluído ou link copiado, nunca no AbortError", () => {
    const page = readPage("EmpresaDetailLandingPage.tsx");

    const shareResolved = page.indexOf("await navigator.share(shareData);");
    const shareTracked = page.indexOf("trackShareSuccess();", shareResolved);
    const abortBranch = page.indexOf('error.name === "AbortError"');
    expect(shareResolved).toBeGreaterThan(-1);
    expect(shareTracked).toBeGreaterThan(shareResolved);
    expect(shareTracked).toBeLessThan(abortBranch);

    const clipboard = page.indexOf("await navigator.clipboard.writeText(");
    const clipboardTracked = page.indexOf("trackShareSuccess();", clipboard);
    const clipboardError = page.indexOf("Não foi possível compartilhar");
    expect(clipboardTracked).toBeGreaterThan(clipboard);
    expect(clipboardTracked).toBeLessThan(clipboardError);

    expect(page).toContain(
      "if (!institutionalBusinessDataId || isBusinessOwner) return;",
    );
    expect(page).toContain(
      "void AnalyticsService.trackShare(institutionalBusinessDataId);",
    );
  });

  it("listagem de empresas: favorito só após toggle confirmado (null/erro não contam)", () => {
    const page = readPage("EmpresasLandingPage.tsx");

    expect(page).toContain("nextIsFavorite = await toggleFavorite(id);");
    expect(page).toContain("if (nextIsFavorite === null) return;");
    expect(page).toContain(
      "void AnalyticsService.trackFavorite(id, nextIsFavorite);",
    );
  });
});
