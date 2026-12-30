import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 325A — residual da 314A: severidade/status fora do contrato
// de ride_reports eram normalizados em silencio para medium/pending
// no detalhe do usuario. Denuncia critica com severidade suja virava
// "medium" (risco escondido) e status sujo de denuncia encerrada
// reabria como "pending". O SSOT rideReport ja prova os enums e
// devolve null fora do contrato; aqui null e erro de leitura,
// nunca um valor inventado.

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  made: [] as Row[],
  received: [] as Row[],
}));

class FakeBuilder implements PromiseLike<{ data: Row[]; error: null }> {
  private kind: "made" | "received" | "none" = "none";

  select() {
    return this;
  }

  eq(column: string, value: unknown) {
    if (column === "reporter_profile_id" && value === "user-1") {
      this.kind = "made";
    }
    if (column === "ride_requests.passenger_profile_id") {
      this.kind = "received";
    }
    return this;
  }

  neq() {
    return this;
  }

  order() {
    return this;
  }

  range() {
    const data =
      this.kind === "made"
        ? state.made
        : this.kind === "received"
          ? state.received
          : [];
    return Promise.resolve({ data, error: null });
  }

  then<TResult1, TResult2>(
    onfulfilled?:
      | ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.range().then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getAccessibleProfilesByIds: vi.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, name: `Nome ${id}` })),
    ),
  },
}));

vi.mock("@/core/admin/services/AdminDriverDetailReadService", () => ({
  AdminDriverDetailReadService: { get: vi.fn(async () => null) },
}));

vi.mock("@/core/mobility/services/runtime", () => ({
  DriverModerationEventsService: {
    listByDriverProfile: vi.fn(async () => []),
  },
}));

import { AdminUserDetailService } from "../AdminUserDetailService";

function reportRow(overrides: Row = {}): Row {
  return {
    id: "report-1",
    title: "Denuncia",
    description: "Descricao",
    severity: "critical",
    status: "under_review",
    created_at: "2026-01-01T00:00:00.000Z",
    reported_at: "2026-01-01T00:00:00.000Z",
    reporter_profile_id: "reporter-1",
    ...overrides,
  };
}

beforeEach(() => {
  state.made = [];
  state.received = [];
});

describe("AdminUserDetailService.loadRideReports — enums provados (onda 325A)", () => {
  it("mapeia o contrato inteiro sem inventar: under_review vira investigating", async () => {
    state.made = [
      reportRow({ id: "r-low", severity: "low", status: "pending" }),
      reportRow({ id: "r-med", severity: "medium", status: "under_review" }),
      reportRow({ id: "r-high", severity: "high", status: "resolved" }),
      reportRow({ id: "r-crit", severity: "critical", status: "dismissed" }),
    ];

    const { reportsMade } =
      await AdminUserDetailService.loadRideReports("user-1");
    const byId = new Map(reportsMade.map((report) => [report.id, report]));
    expect(byId.get("r-low")).toMatchObject({
      severity: "low",
      status: "pending",
    });
    expect(byId.get("r-med")).toMatchObject({
      severity: "medium",
      status: "investigating",
    });
    expect(byId.get("r-high")).toMatchObject({
      severity: "high",
      status: "resolved",
    });
    expect(byId.get("r-crit")).toMatchObject({
      severity: "critical",
      status: "dismissed",
    });
  });

  it.each(["urgent", "", null, "CRITICAL"])(
    "severidade fora do contrato (%s) lanca, nao vira medium",
    async (severity) => {
      state.made = [reportRow({ severity })];
      await expect(
        AdminUserDetailService.loadRideReports("user-1"),
      ).rejects.toThrow(/severity/i);
    },
  );

  it.each(["closed", "", null, "investigating"])(
    "status fora do contrato (%s) lanca, nao reabre como pending",
    async (status) => {
      state.made = [reportRow({ status })];
      await expect(
        AdminUserDetailService.loadRideReports("user-1"),
      ).rejects.toThrow(/status/i);
    },
  );

  it("lixo na lista de recebidas tambem lanca", async () => {
    state.received = [reportRow({ severity: "severe" })];
    await expect(
      AdminUserDetailService.loadRideReports("user-1"),
    ).rejects.toThrow(/severity/i);
  });
});
