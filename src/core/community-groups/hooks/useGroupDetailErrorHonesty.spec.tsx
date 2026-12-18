import { readFileSync } from "node:fs";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGroupDetail } from "./useGroups";

// Onda 290B — detalhe do grupo: erro != vazio/inexistente, sem sucesso
// falso. Falha de leitura expõe `error` (+retry), inexistente legítimo
// expõe `notFound`, refetch falho mantém dados sinalizados `isStale`.

const mocks = vi.hoisted(() => ({
  getGroupById: vi.fn(),
  getGroupMembers: vi.fn(),
  // Referência estável: objeto novo a cada render recriaria loadGroup
  // e o efeito recarregaria em loop.
  session: { activeProfile: { id: "me" } },
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => mocks.session,
}));

vi.mock("@/core/social/services/SocialGroupInteractionsService", () => ({
  SocialGroupInteractionsService: {
    getOwnGroupMembership: async () => ({ role: "admin" }),
  },
}));

vi.mock("@/core/social/services/GroupService", () => ({
  GroupService: {
    getGroupById: mocks.getGroupById,
    getGroupMembers: mocks.getGroupMembers,
  },
}));

const group = { id: "g1", name: "Grupo Um" } as never;
const members = [
  {
    id: "m1",
    group_id: "g1",
    member_profile_id: "me",
    role: "admin",
    joined_at: "2026-01-01",
    profile: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useGroupDetail — honestidade de erro (onda 290B)", () => {
  it("falha ao buscar grupo: error exposto, não afirma não-encontrado", async () => {
    mocks.getGroupById.mockRejectedValue(new Error("rede caiu"));
    const { result } = renderHook(() => useGroupDetail("g1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error?.message).toBe("rede caiu");
    expect(result.current.notFound).toBe(false);
    expect(result.current.group).toBeNull();
    expect(result.current.isStale).toBe(false);
  });

  it("grupo inexistente legítimo: notFound, sem error", async () => {
    mocks.getGroupById.mockResolvedValue(null);
    const { result } = renderHook(() => useGroupDetail("g1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notFound).toBe(true);
    expect(result.current.error).toBeNull();
    expect(mocks.getGroupMembers).not.toHaveBeenCalled();
  });

  it("falha nos membros na 1ª carga: nada parcial vira verdade", async () => {
    mocks.getGroupById.mockResolvedValue(group);
    mocks.getGroupMembers.mockRejectedValue(new Error("membros falhou"));
    const { result } = renderHook(() => useGroupDetail("g1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error?.message).toBe("membros falhou");
    // Sem grupo confirmado junto: página mostra alerta+retry, nunca
    // "0 membros" com isMember/userRole apagados.
    expect(result.current.group).toBeNull();
    expect(result.current.notFound).toBe(false);
  });

  it("refetch falho mantém grupo/membership sinalizados stale; retry limpa", async () => {
    mocks.getGroupById.mockResolvedValue(group);
    mocks.getGroupMembers.mockResolvedValue(members);
    const { result } = renderHook(() => useGroupDetail("g1"));
    await waitFor(() => expect(result.current.group).not.toBeNull());
    expect(result.current.isMember).toBe(true);
    expect(result.current.userRole).toBe("admin");

    mocks.getGroupMembers.mockRejectedValueOnce(new Error("caiu"));
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error?.message).toBe("caiu");
    expect(result.current.isStale).toBe(true);
    expect(result.current.group).not.toBeNull();
    expect(result.current.members).toHaveLength(1);
    expect(result.current.isMember).toBe(true);
    expect(result.current.userRole).toBe("admin");

    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isStale).toBe(false);
  });

  it("sem id: loading encerra (não gira para sempre)", async () => {
    const { result } = renderHook(() => useGroupDetail(undefined));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.notFound).toBe(true);
    expect(mocks.getGroupById).not.toHaveBeenCalled();
  });

  it("guarda de corrida: resposta antiga não sobrescreve a nova", async () => {
    let resolveOld!: (value: unknown) => void;
    mocks.getGroupById
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveOld = resolve)),
      )
      .mockResolvedValue({ id: "g2", name: "Grupo Dois" });
    mocks.getGroupMembers.mockResolvedValue([]);
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useGroupDetail(id),
      { initialProps: { id: "g1" } },
    );
    rerender({ id: "g2" });
    await waitFor(() =>
      expect(result.current.group?.id).toBe("g2"),
    );
    await act(async () => {
      resolveOld({ id: "g1", name: "Grupo Um" });
    });
    expect(result.current.group?.id).toBe("g2");
    expect(result.current.error).toBeNull();
  });
});

describe("serviços/página — contrato de relançamento (onda 290B)", () => {
  const groupService = readFileSync(
    "src/core/social/services/GroupService.ts",
    "utf8",
  );
  const interactions = readFileSync(
    "src/core/social/services/SocialGroupInteractionsService.ts",
    "utf8",
  );
  const page = readFileSync(
    "src/core/community-groups/pages/GrupoDetailPage.tsx",
    "utf8",
  );

  it("getGroupById/getGroupMembers relançam em vez de null/[]", () => {
    for (const action of ["getGroupById", "getGroupMembers"]) {
      const slice = groupService.slice(groupService.indexOf(`action: "${action}"`));
      expect(slice.slice(0, 400)).toContain("throw error;");
    }
    const slice = interactions.slice(
      interactions.indexOf('action: "getGroupMembers"'),
    );
    expect(slice.slice(0, 400)).toContain("throw error;");
  });

  it("página: alerta+retry no erro, banner stale, role sem sucesso falso", () => {
    expect(page).toContain("Não foi possível carregar o grupo");
    expect(page).toContain("podem estar desatualizados");
    expect(page).toContain('role="alert"');
    const roleChange = page.slice(page.indexOf("handleRoleChange"));
    expect(roleChange.slice(0, 900)).toContain("catch (err: unknown)");
    expect(roleChange.indexOf("catch")).toBeLessThan(
      roleChange.indexOf('toast.success("Função atualizada")'),
    );
  });
});
