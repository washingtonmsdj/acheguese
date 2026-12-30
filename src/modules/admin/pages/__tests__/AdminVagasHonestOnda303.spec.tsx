import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 303A: AdminVagas ignorava o erro das 3 queries — cards e
// analytics exibiam 0/"sem dados", lista e expirando exibiam vazio,
// e getVagasExpirando engolia erro como []. Erro/carregando nunca
// pode virar zero/vazio; zero so com leitura confirmada.

const payload = vi.hoisted(() => ({
  current: { data: [] as unknown[] | null, error: null as { message: string } | null, count: 0 as number | null },
}));

class FakeBuilder implements PromiseLike<typeof payload.current> {
  select() { return this; }
  eq() { return this; }
  neq() { return this; }
  in() { return this; }
  or() { return this; }
  not() { return this; }
  gte() { return this; }
  lte() { return this; }
  order() { return this; }
  range() { return this; }
  then<TResult1 = typeof payload.current, TResult2 = never>(
    onfulfilled?: ((value: typeof payload.current) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(payload.current).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/core/work-opportunities/services/VagaPublicationDistributionService", () => ({
  VagaPublicationDistributionService: { distributePublishedVaga: vi.fn(async () => undefined) },
}));

import { AdminVagasService, type VagaStats } from "@/core/admin/services/AdminVagasService";
import { AdminVagasAnalytics } from "../AdminVagasAnalytics";
import { AdminVagasStatsCards } from "../AdminVagasStatsCards";

const zeroStats: VagaStats = {
  total: 0, draft: 0, pendingReview: 0, published: 0, paused: 0,
  closed: 0, expired: 0, rejected: 0, removed: 0, urgentes: 0,
  destaques: 0, byContrato: {}, byModalidade: {}, byNivel: {},
};

beforeEach(() => {
  payload.current = { data: [], error: null, count: 0 };
});

describe("AdminVagasService honesto (onda 303A)", () => {
  it("getVagasExpirando: erro lanca, nao devolve []", async () => {
    payload.current = { data: null, error: { message: "boom" }, count: null };
    await expect(AdminVagasService.getVagasExpirando(7)).rejects.toBeTruthy();
  });

  it("getVagasExpirando: vazio confirmado segue []", async () => {
    await expect(AdminVagasService.getVagasExpirando(7)).resolves.toEqual([]);
  });

  it("getStats: payload nulo sem erro lanca, nao vira total 0", async () => {
    payload.current = { data: null, error: null, count: null };
    await expect(AdminVagasService.getStats()).rejects.toBeTruthy();
  });

  it("getAllVagas: count ausente lanca, nao inventa total 0", async () => {
    payload.current = { data: [], error: null, count: null };
    await expect(AdminVagasService.getAllVagas({ page: 1, limit: 20 })).rejects.toBeTruthy();
  });

  it("getAllVagas: pagina/limite invalidos lancam", async () => {
    await expect(AdminVagasService.getAllVagas({ page: 0, limit: 20 })).rejects.toBeTruthy();
    await expect(AdminVagasService.getAllVagas({ page: 1, limit: 0 })).rejects.toBeTruthy();
    await expect(AdminVagasService.getAllVagas({ page: Number.NaN, limit: 20 })).rejects.toBeTruthy();
  });

  it("getAllVagas: vazio confirmado com count 0", async () => {
    const result = await AdminVagasService.getAllVagas({ page: 1, limit: 20 });
    expect(result).toMatchObject({ data: [], count: 0, totalPages: 0 });
  });
});

describe("cards/analytics sem medicao (onda 303A)", () => {
  it("stats undefined: '—' e sem denominador, nunca 0/0%", () => {
    const { container } = render(<AdminVagasStatsCards stats={undefined} />);
    expect(container.textContent).toContain("—");
    expect(container.textContent).toContain("Sem denominador medido");
    expect(container.textContent).not.toContain("0%");
  });

  it("zero confirmado: 0 real e percentual sem denominador", () => {
    const { container } = render(<AdminVagasStatsCards stats={zeroStats} />);
    expect(container.textContent).toContain("0 publicadas");
    expect(container.textContent).toContain("Sem denominador medido");
    expect(container.textContent).not.toContain("—");
  });

  it("analytics undefined: indisponivel, nao 'sem dados'/zero", () => {
    render(<AdminVagasAnalytics stats={undefined} />);
    expect(screen.getAllByText("Métricas indisponíveis")).toHaveLength(2);
    expect(screen.queryByText("Sem dados de contrato")).toBeNull();
  });

  it("analytics zero confirmado: sem dados real", () => {
    render(<AdminVagasAnalytics stats={zeroStats} />);
    expect(screen.getByText("Sem dados de contrato")).toBeTruthy();
    expect(screen.queryByText("Métricas indisponíveis")).toBeNull();
  });
});
