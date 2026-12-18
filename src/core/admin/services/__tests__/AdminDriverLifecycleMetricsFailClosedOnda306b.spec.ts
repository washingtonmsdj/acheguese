import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 306B mobilidade2: payload nulo sem erro virava página vazia
// (`data ?? []`) e o admin afirmava 0 corridas, 0% de cancelamento
// e 0 suspensões sem prova. Linha malformada/fora do conjunto/id
// repetido também era descartada ou contada em dobro em silêncio.
// Contrato: só `[]` comprovado é zero; o resto lança.

type Row = Record<string, unknown>;
type Payload = { data: Row[] | null; error: { message: string } | null };

const store = vi.hoisted(() => ({
  rides: [] as Row[] | null,
  suspensions: [] as Row[] | null,
  rideError: null as { message: string } | null,
}));

class FakeBuilder implements PromiseLike<Payload> {
  constructor(private table: string) {}
  select() { return this; }
  in() { return this; }
  eq() { return this; }
  order() { return this; }
  range(from: number, to: number) {
    const all = this.table === "ride_requests" ? store.rides : store.suspensions;
    this.payload = {
      data: all === null ? null : all.slice(from, to + 1),
      error: this.table === "ride_requests" ? store.rideError : null,
    };
    return this;
  }
  private payload: Payload = { data: [], error: null };
  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?: ((value: Payload) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.payload).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => new FakeBuilder(table) },
}));

import { AdminDriverLifecycleMetricsService } from "../AdminDriverLifecycleMetricsService";

const ride = (id: string, status = "completed", driver = "p1"): Row => ({
  id, driver_profile_id: driver, status,
});
const suspension = (id: string, action = "suspended", driver = "p1"): Row => ({
  id, driver_profile_id: driver, action,
});

describe("AdminDriverLifecycleMetricsService fail-closed (onda 306B)", () => {
  beforeEach(() => {
    store.rides = [];
    store.suspensions = [];
    store.rideError = null;
  });

  it("vazio comprovado é zero; contagem e taxa reais são preservadas", async () => {
    const empty = await AdminDriverLifecycleMetricsService.load(["p1"]);
    expect(empty.get("p1")).toEqual({
      assignedRideCount: 0, driverCancelledRideCount: 0,
      driverCancellationRate: 0, suspensionCount: 0,
    });

    store.rides = [ride("r1"), ride("r2", "cancelled_by_driver"), ride("r3", "cancelled")];
    store.suspensions = [suspension("s1"), suspension("s2")];
    const metrics = await AdminDriverLifecycleMetricsService.load(["p1", "p1"]);
    expect(metrics.get("p1")).toEqual({
      assignedRideCount: 3, driverCancelledRideCount: 1,
      driverCancellationRate: (1 / 3) * 100, suspensionCount: 2,
    });
  });

  it("payload nulo sem erro lança, não afirma zero", async () => {
    store.rides = null;
    await expect(AdminDriverLifecycleMetricsService.load(["p1"])).rejects.toThrow();
    store.rides = [];
    store.suspensions = null;
    await expect(AdminDriverLifecycleMetricsService.load(["p1"])).rejects.toThrow();
  });

  it("erro de consulta propaga", async () => {
    store.rideError = { message: "boom" };
    await expect(AdminDriverLifecycleMetricsService.load(["p1"])).rejects.toThrow();
  });

  it.each([
    ["status ausente", [ride("r1", "")], []],
    ["motorista nulo", [{ id: "r1", driver_profile_id: null, status: "completed" }], []],
    ["motorista fora do conjunto", [ride("r1", "completed", "p9")], []],
    ["id repetido", [ride("r1"), ride("r1", "cancelled_by_driver")], []],
    ["suspensão com outra ação", [], [suspension("s1", "reactivated")]],
    ["suspensão de outro motorista", [], [suspension("s1", "suspended", "p9")]],
  ])("linha fora do contrato lança: %s", async (_name, rides, suspensions) => {
    store.rides = rides as Row[];
    store.suspensions = suspensions as Row[];
    await expect(AdminDriverLifecycleMetricsService.load(["p1"])).rejects.toThrow();
  });

  it("id de perfil inválido lança em vez de sumir do mapa", async () => {
    await expect(AdminDriverLifecycleMetricsService.load([""])).rejects.toThrow();
    await expect(
      AdminDriverLifecycleMetricsService.load([null as unknown as string]),
    ).rejects.toThrow();
    await expect(AdminDriverLifecycleMetricsService.load([])).resolves.toEqual(new Map());
  });
});
