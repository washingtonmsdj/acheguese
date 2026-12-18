import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 280 — denuncia de anuncio com destino honesto + residuos
// erro->[]/0. createReport gravava em classified_reports, o badge
// contava pendentes, mas a pagina /admin/classificados/denuncias so
// mostrava trust_events de comentarios: fila linkada errada e
// updateReportStatus sem chamador. Irmaos de estatistica e a
// contagem de pendentes engoliam erro em 0/[].

const db = vi.hoisted(() => {
  const state: {
    result: { data: unknown; error: unknown; count: number | null };
  } = { result: { data: [], error: null, count: 0 } };
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "or", "gte", "lte", "order", "limit"]) {
    builder[method] = () => builder;
  }
  builder.then = (
    resolve: (value: typeof state.result) => void,
  ) => resolve(state.result);
  return { state, from: vi.fn(() => builder) };
});

vi.mock("@/integrations/supabase", () => ({ supabase: { from: db.from } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/location", () => ({
  applyTerritoryFilter: (query: unknown) => query,
  LocationHierarchyReadService: { getDescendantIds: vi.fn(async () => []) },
}));
vi.mock("@/core/location/services/LocationService", () => ({
  LocationService: class {
    async getLocationById() {
      return { location: { type: "city", parent_id: null } };
    }
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({}),
}));

import {
  classifiedReportService,
  isClassifiedReportDuplicateError,
} from "../ClassifiedReportService";
import {
  getClassifiedsCreatedInPeriod,
  getRecentClassifieds,
  getTotalClassifiedsCount,
} from "../classifieds.queries";

const read = (path: string) => readFileSync(path, "utf8");
const boom = { message: "boom", code: "XX000" };

beforeEach(() => {
  db.state.result = { data: [], error: null, count: 0 };
});

describe("classificados denuncia/residuos onda 280", () => {
  it("erro do banco rejeita nos residuos (nao vira []/0)", async () => {
    db.state.result = { data: null, error: boom, count: null };
    await expect(getTotalClassifiedsCount()).rejects.toMatchObject(boom);
    await expect(getRecentClassifieds()).rejects.toMatchObject(boom);
    await expect(
      getClassifiedsCreatedInPeriod(new Date(0), new Date(1)),
    ).rejects.toMatchObject(boom);
    await expect(
      classifiedReportService.getPendingReportsCount(),
    ).rejects.toMatchObject(boom);
    await expect(classifiedReportService.listReports()).rejects.toMatchObject(
      boom,
    );
  });

  it("vazio real continua vazio/zero", async () => {
    await expect(getTotalClassifiedsCount()).resolves.toBe(0);
    await expect(getRecentClassifieds()).resolves.toEqual([]);
    await expect(
      classifiedReportService.getPendingReportsCount(),
    ).resolves.toBe(0);
    await expect(classifiedReportService.listReports()).resolves.toEqual([]);
  });

  it("listReports mapeia a fila de anuncios", async () => {
    db.state.result = {
      data: [
        {
          id: "r1",
          classified_id: "c1",
          reporter_id: "p1",
          reason: "fraud",
          description: "  golpe  ",
          status: "pending",
          created_at: "2026-12-17T00:00:00Z",
          updated_at: "2026-12-17T00:00:00Z",
          reviewed_by: null,
          reviewed_at: null,
          admin_notes: null,
        },
      ],
      error: null,
      count: null,
    };
    const reports = await classifiedReportService.listReports("pending");
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      id: "r1",
      reason: "fraud",
      description: "golpe",
      status: "pending",
    });
  });

  it("duplicada pendente (23505) nao e erro transitorio", () => {
    expect(isClassifiedReportDuplicateError({ code: "23505" })).toBe(true);
    expect(isClassifiedReportDuplicateError(boom)).toBe(false);
    expect(isClassifiedReportDuplicateError(null)).toBe(false);
  });

  it("fila admin le classified_reports e modera; comentarios seguem", () => {
    const page = read("src/modules/admin/pages/AdminClassificadosDenuncias.tsx");
    expect(page).toContain("classifiedReportService.listReports");
    expect(page).toContain("classifiedReportService.updateReportStatus");
    expect(page).toContain('id="denuncias-anuncios"');
    expect(page).toContain('id="denuncias-comentarios"');
    expect(page).toContain("Não foi possível carregar as denúncias de anúncios");
    expect(page).toContain("TrustEventsQueue");
  });

  it("links de fila apontam pra secao certa", () => {
    const fed = read(
      "src/modules/admin/components/moderation/FederatedModerationQueue.tsx",
    );
    // Rota deriva do registry SSOT (superficie classificados-denuncias)
    // com a ancora da secao de anuncios preservada.
    expect(fed).toContain('"classificados-denuncias"');
    expect(fed).toContain("#denuncias-anuncios");
    expect(fed).not.toContain('"/admin/classificados/denuncias');
    const trust = read("src/core/admin/components/TrustEventQueueCard.tsx");
    expect(trust).toContain(
      "/admin/classificados/denuncias#denuncias-comentarios",
    );
  });

  it("detalhe: dono nao denuncia, duplicada honesta, sellerAds erro+retry", () => {
    const detail = read("src/modules/classifieds/pages/ClassificadoDetailPage.tsx");
    expect(detail).toContain("Você não pode denunciar o próprio anúncio.");
    expect(detail).toContain("Denúncia já registrada");
    expect(detail).toContain("sellerAdsError");
    expect(detail).toContain(
      "Não foi possível carregar os outros anúncios do vendedor",
    );
    const hook = read("src/modules/classifieds/hooks/useSellerAds.ts");
    expect(hook).toContain("error: query.error");
    expect(hook).toContain("refetch: query.refetch");
  });

  it("comentarios e badge distinguem erro de vazio/zero", () => {
    const comments = read(
      "src/modules/classifieds/components/detail/ClassifiedCommentsSection.tsx",
    );
    expect(comments).toContain("Não foi possível carregar os comentários");
    expect(comments).toContain("!commentsQuery.isError && comments.length === 0");
    const layout = read("src/modules/admin/pages/AdminLayout.tsx");
    expect(layout).toContain('if (pendingReportsError) return "!";');
  });
});
