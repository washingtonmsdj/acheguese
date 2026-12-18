import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 304A: fila de reivindicacoes — erro != fila limpa, e
// school_type desconhecido nunca libera aprovacao de escola publica.
const state = vi.hoisted(() => ({
  claims: { data: [] as unknown, error: null as unknown },
  business: { data: null as unknown, error: null as unknown },
  education: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const result =
        table === "business_claims"
          ? state.claims
          : table === "business_data"
            ? state.business
            : state.education;
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "order", "eq", "range"]) {
        builder[m] = () => builder;
      }
      builder.maybeSingle = async () => result;
      builder.then = (resolve: (v: unknown) => unknown) =>
        Promise.resolve(result).then(resolve);
      return builder;
    },
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: vi.fn(async () => ({ name: "Empresa" })) },
}));
vi.mock("@/core/analytics/AnalyticsService", () => ({ AnalyticsService: {} }));
vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));
vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
  invokeSupabaseBrokerCommand: vi.fn(),
}));

import { getBusinessClaimDetails, getBusinessClaims } from "./business.admin";
import { resolveClaimsListState } from "@/modules/admin/pages/adminReivindicacoesState";

const claim = (over: Record<string, unknown> = {}) => ({
  id: "c1",
  user_id: "u1",
  business_id: "b1",
  status: "pendente",
  ...over,
});

beforeEach(() => {
  state.claims = { data: [], error: null };
  state.business = { data: { profile_id: "p1" }, error: null };
  state.education = { data: { school_type: "public" }, error: null };
});

describe("getBusinessClaims (304A)", () => {
  it("erro de leitura propaga, nao vira fila vazia", async () => {
    state.claims = { data: null, error: new Error("db down") };
    await expect(getBusinessClaims("pendente")).rejects.toThrow("db down");
  });
  it("payload nao-lista e erro", async () => {
    state.claims = { data: null, error: null };
    await expect(getBusinessClaims("pendente")).rejects.toThrow(/Invalid/);
  });
  it("linha de outro status nao entra na fila filtrada", async () => {
    state.claims = { data: [claim({ status: "aprovada" })], error: null };
    await expect(getBusinessClaims("pendente")).rejects.toThrow(/Invalid/);
  });
  it("duplicada/malformada e erro", async () => {
    state.claims = { data: [claim(), claim()], error: null };
    await expect(getBusinessClaims()).rejects.toThrow(/Invalid/);
    state.claims = { data: [claim({ user_id: "" })], error: null };
    await expect(getBusinessClaims()).rejects.toThrow(/Invalid/);
  });
  it("vazio real continua [] e valido passa", async () => {
    await expect(getBusinessClaims("pendente")).resolves.toEqual([]);
    state.claims = { data: [claim()], error: null };
    await expect(getBusinessClaims("pendente")).resolves.toHaveLength(1);
  });
});

describe("getBusinessClaimDetails (304A)", () => {
  it("erro ao ler school_type propaga (sem aprovar no escuro)", async () => {
    state.education = { data: null, error: new Error("edu down") };
    await expect(getBusinessClaimDetails("b1")).rejects.toThrow("edu down");
  });
  it("erro ao ler empresa propaga; ausente real e null", async () => {
    state.business = { data: null, error: new Error("biz down") };
    await expect(getBusinessClaimDetails("b1")).rejects.toThrow("biz down");
    state.business = { data: null, error: null };
    await expect(getBusinessClaimDetails("b1")).resolves.toBeNull();
  });
  it("escola publica resolvida de verdade", async () => {
    await expect(getBusinessClaimDetails("b1")).resolves.toMatchObject({
      school_type: "public",
    });
  });
});

describe("estado da lista (304A)", () => {
  it("erro nunca e empty", () => {
    expect(
      resolveClaimsListState({ loading: false, loadError: true, count: 0 }),
    ).toBe("error");
    expect(
      resolveClaimsListState({ loading: false, loadError: false, count: 0 }),
    ).toBe("empty");
    expect(
      resolveClaimsListState({ loading: true, loadError: true, count: 0 }),
    ).toBe("loading");
    // Stale: lista confirmada nao some em refetch falho/carregando.
    expect(
      resolveClaimsListState({ loading: false, loadError: true, count: 3 }),
    ).toBe("list");
    expect(
      resolveClaimsListState({ loading: true, loadError: false, count: 3 }),
    ).toBe("loading");
  });
});
