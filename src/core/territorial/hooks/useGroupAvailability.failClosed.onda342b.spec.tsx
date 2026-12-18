import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ModuleKey } from "@/core/rollout/types";
import type { GroupAvailabilityResult } from "../types";
import { useGroupAvailability } from "./useGroupAvailability";
import { useGroupSurfaceAvailability } from "./useGroupSurfaceAvailability";

const service = vi.hoisted(() => ({
  getGroupModuleAvailability: vi.fn(),
}));

vi.mock("../GroupAvailabilityService", () => ({
  groupAvailabilityService: service,
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function proven(
  overrides: Partial<GroupAvailabilityResult> = {},
): GroupAvailabilityResult {
  return {
    module_key: ModuleKey.COMMUNITY,
    group_id: "group-1",
    availability: "partial",
    active_member_ids: ["loc-a"],
    member_statuses: [],
    total_active_members: 2,
    active_module_members: 1,
    ...overrides,
  };
}

beforeEach(() => {
  service.getGroupModuleAvailability.mockReset();
});

describe("useGroupAvailability fail-closed (onda 342B)", () => {
  it("erro de leitura é desconhecido, nunca 'none' nem []", async () => {
    service.getGroupModuleAvailability.mockRejectedValue(new Error("db"));
    const { result } = renderHook(
      () => useGroupAvailability("group-1", ModuleKey.COMMUNITY),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.availability).toBeUndefined();
    expect(result.current.active_member_ids).toBeUndefined();
    expect(result.current.result).toBeNull();
  });

  it("resultado provado é afirmado como veio", async () => {
    service.getGroupModuleAvailability.mockResolvedValue(proven());
    const { result } = renderHook(
      () => useGroupAvailability("group-1", ModuleKey.COMMUNITY),
      { wrapper },
    );
    await waitFor(() => expect(result.current.availability).toBe("partial"));
    expect(result.current.active_member_ids).toEqual(["loc-a"]);
    expect(result.current.isError).toBe(false);
  });

  it("resposta de outro grupo/módulo ou contagem divergente não prova", async () => {
    for (const bad of [
      proven({ group_id: "group-2" }),
      proven({ module_key: ModuleKey.BUSINESS }),
      proven({ availability: "full" }),
      proven({ active_member_ids: ["loc-a", "loc-a"] }),
      proven({ active_module_members: 2 }),
      proven({ availability: "none" }),
    ]) {
      service.getGroupModuleAvailability.mockResolvedValue(bad);
      const { result, unmount } = renderHook(
        () => useGroupAvailability("group-1", ModuleKey.COMMUNITY),
        { wrapper },
      );
      await waitFor(() => expect(result.current.isError).toBe(true));
      expect(result.current.availability).toBeUndefined();
      expect(result.current.result).toBeNull();
      unmount();
    }
  });

  it("grupo em branco/sentinela ou módulo inventado nem consulta", async () => {
    for (const [groupId, moduleKey] of [
      ["  ", ModuleKey.COMMUNITY],
      ["undefined", ModuleKey.COMMUNITY],
      ["group-1", "inventado" as ModuleKey],
    ] as const) {
      const { result, unmount } = renderHook(
        () => useGroupAvailability(groupId, moduleKey),
        { wrapper },
      );
      expect(result.current.isError).toBe(true);
      expect(result.current.availability).toBeUndefined();
      unmount();
    }
    expect(service.getGroupModuleAvailability).not.toHaveBeenCalled();
  });

  it("sem grupo é não aplicável, não erro nem 'none'", () => {
    const { result } = renderHook(
      () => useGroupAvailability(null, ModuleKey.COMMUNITY),
      { wrapper },
    );
    expect(result.current.isError).toBe(false);
    expect(result.current.availability).toBeUndefined();
    expect(result.current.result).toBeNull();
    expect(service.getGroupModuleAvailability).not.toHaveBeenCalled();
  });
});

describe("useGroupSurfaceAvailability fail-closed (onda 342B)", () => {
  it("falha de um módulo não vira agregado parcial afirmado", async () => {
    service.getGroupModuleAvailability.mockImplementation(
      (_groupId: string, moduleKey: ModuleKey) =>
        moduleKey === ModuleKey.COMMUNITY
          ? Promise.resolve(proven())
          : Promise.reject(new Error("db")),
    );
    const { result } = renderHook(
      () =>
        useGroupSurfaceAvailability("group-1", [
          ModuleKey.COMMUNITY,
          ModuleKey.BUSINESS,
        ]),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.availability).toBeUndefined();
    expect(result.current.active_member_ids).toBeUndefined();
    expect(result.current.result).toBeNull();
  });

  it("todas as leituras provadas agregam normalmente", async () => {
    service.getGroupModuleAvailability.mockImplementation(
      (_groupId: string, moduleKey: ModuleKey) =>
        Promise.resolve(
          proven({
            module_key: moduleKey,
            availability: "full",
            active_member_ids: ["loc-a", "loc-b"],
            active_module_members: 2,
          }),
        ),
    );
    const { result } = renderHook(
      () =>
        useGroupSurfaceAvailability("group-1", [
          ModuleKey.COMMUNITY,
          ModuleKey.BUSINESS,
        ]),
      { wrapper },
    );
    await waitFor(() => expect(result.current.availability).toBe("full"));
    expect(result.current.active_member_ids).toEqual(["loc-a", "loc-b"]);
    expect(result.current.isError).toBe(false);
  });
});
