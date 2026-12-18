import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  calls: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["update", "eq"]) b[m] = vi.fn(() => b);
      b.select = vi.fn((cols: string) => {
        state.calls.push(cols);
        return b;
      });
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminCommunityInterestService } from "../AdminCommunityInterestService";

const patch = { admin_status: "contacted", admin_notes: "ligou" } as const;

describe("updateRegistration ack exato (onda 332A)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.calls = [];
  });

  it("ack exato id+status+notas confirma e pede o eco no select", async () => {
    state.result = {
      data: [{ id: "r1", admin_status: "contacted", admin_notes: "ligou" }],
      error: null,
    };
    await expect(
      adminCommunityInterestService.updateRegistration("r1", patch),
    ).resolves.toEqual({ ok: true });
    expect(state.calls[0]).toContain("admin_status");
    expect(state.calls[0]).toContain("admin_notes");
  });

  it("linha de outro registro nao confirma", async () => {
    state.result = {
      data: [{ id: "r2", admin_status: "contacted", admin_notes: "ligou" }],
      error: null,
    };
    const res = await adminCommunityInterestService.updateRegistration("r1", patch);
    expect(res.ok).toBe(false);
  });

  it("status divergente nao confirma", async () => {
    state.result = {
      data: [{ id: "r1", admin_status: "new", admin_notes: "ligou" }],
      error: null,
    };
    const res = await adminCommunityInterestService.updateRegistration("r1", patch);
    expect(res.ok).toBe(false);
  });

  it("notas divergentes e duplicado nao confirmam", async () => {
    state.result = {
      data: [{ id: "r1", admin_status: "contacted", admin_notes: null }],
      error: null,
    };
    expect(
      (await adminCommunityInterestService.updateRegistration("r1", patch)).ok,
    ).toBe(false);
    state.result = {
      data: [
        { id: "r1", admin_status: "contacted", admin_notes: "ligou" },
        { id: "r1", admin_status: "contacted", admin_notes: "ligou" },
      ],
      error: null,
    };
    expect(
      (await adminCommunityInterestService.updateRegistration("r1", patch)).ok,
    ).toBe(false);
  });

  it("sem linha, id vazio e status fora do enum falham sem sucesso", async () => {
    expect(
      (await adminCommunityInterestService.updateRegistration("r1", patch)).ok,
    ).toBe(false);
    expect(
      (await adminCommunityInterestService.updateRegistration(" ", patch)).ok,
    ).toBe(false);
    expect(
      (
        await adminCommunityInterestService.updateRegistration("r1", {
          admin_status: "arquivado" as never,
        })
      ).ok,
    ).toBe(false);
  });
});
