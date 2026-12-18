import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProfileLinks: vi.fn(),
  createLink: vi.fn(),
  updateLink: vi.fn(),
  deleteLink: vi.fn(),
  reorderLinks: vi.fn(),
}));

vi.mock("../../services/multi-profile", () => ({
  ProfileLinksService: {
    getProfileLinks: mocks.getProfileLinks,
    createLink: mocks.createLink,
    updateLink: mocks.updateLink,
    deleteLink: mocks.deleteLink,
    reorderLinks: mocks.reorderLinks,
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn() },
}));

import { useProfileLinks } from "../useProfileLinks";
import type { ProfileLink } from "../../services/multi-profile/types";

function link(id: string, from: string): ProfileLink {
  return {
    id,
    from_profile_id: from,
    to_profile_id: `to-${id}`,
    link_type: "owns",
    is_public: true,
    display_order: 0,
    created_at: "2026-12-18T00:00:00Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { resolve, reject, promise };
}

describe("useProfileLinks — vínculos pertencem ao perfil exibido (onda 300A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resposta tardia do perfil anterior não sobrescreve a lista do novo", async () => {
    const readA = deferred<ProfileLink[]>();
    const readB = deferred<ProfileLink[]>();
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      profileId === "perfil-a" ? readA.promise : readB.promise,
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string | null }) => useProfileLinks(profileId),
      { initialProps: { profileId: "perfil-a" } },
    );
    rerender({ profileId: "perfil-b" });

    await act(async () => {
      readB.resolve([link("link-b", "perfil-b")]);
    });
    expect(result.current.links.map((l) => l.id)).toEqual(["link-b"]);
    expect(result.current.loading).toBe(false);

    // A leitura antiga resolve depois: não pode repovoar a tela de B.
    await act(async () => {
      readA.resolve([link("link-a", "perfil-a")]);
    });
    expect(result.current.links.map((l) => l.id)).toEqual(["link-b"]);
    expect(result.current.error).toBeNull();
  });

  it("falha tardia do perfil anterior não vira erro do novo nem apaga a lista dele", async () => {
    const readA = deferred<ProfileLink[]>();
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      profileId === "perfil-a"
        ? readA.promise
        : Promise.resolve([link("link-b", "perfil-b")]),
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string | null }) => useProfileLinks(profileId),
      { initialProps: { profileId: "perfil-a" } },
    );
    rerender({ profileId: "perfil-b" });
    await waitFor(() =>
      expect(result.current.links.map((l) => l.id)).toEqual(["link-b"]),
    );

    await act(async () => {
      readA.reject(new Error("rede caiu"));
    });
    expect(result.current.error).toBeNull();
    expect(result.current.links.map((l) => l.id)).toEqual(["link-b"]);
    expect(result.current.loading).toBe(false);
  });

  it("erro na leitura do novo perfil não mantém vínculos do anterior editáveis", async () => {
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      profileId === "perfil-a"
        ? Promise.resolve([link("link-a", "perfil-a")])
        : Promise.reject(new Error("rede caiu")),
    );

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string | null }) => useProfileLinks(profileId),
      { initialProps: { profileId: "perfil-a" } },
    );
    await waitFor(() =>
      expect(result.current.links.map((l) => l.id)).toEqual(["link-a"]),
    );

    rerender({ profileId: "perfil-b" });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    // Erro de B com lista de A = vínculos de outro perfil sob o nome de B.
    expect(result.current.links).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it("trocar para nenhum perfil limpa lista/erro/loading e ignora leitura em voo", async () => {
    const readA = deferred<ProfileLink[]>();
    mocks.getProfileLinks.mockImplementation(() => readA.promise);

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string | null }) => useProfileLinks(profileId),
      { initialProps: { profileId: "perfil-a" } },
    );
    expect(result.current.loading).toBe(true);

    rerender({ profileId: null });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.links).toEqual([]);
    expect(result.current.error).toBeNull();

    await act(async () => {
      readA.resolve([link("link-a", "perfil-a")]);
    });
    expect(result.current.links).toEqual([]);
  });

  it("mutação do perfil anterior concluída após a troca não recarrega por cima do novo", async () => {
    const createA = deferred<{ success: boolean }>();
    mocks.getProfileLinks.mockImplementation((profileId: string) =>
      Promise.resolve([link(`link-${profileId}`, profileId)]),
    );
    mocks.createLink.mockImplementation(() => createA.promise);

    const { result, rerender } = renderHook(
      ({ profileId }: { profileId: string | null }) => useProfileLinks(profileId),
      { initialProps: { profileId: "perfil-a" } },
    );
    await waitFor(() =>
      expect(result.current.links.map((l) => l.id)).toEqual(["link-perfil-a"]),
    );

    let createPromise!: Promise<unknown>;
    act(() => {
      createPromise = result.current.createLink("to-x", "owns", true, 1);
    });

    rerender({ profileId: "perfil-b" });
    await waitFor(() =>
      expect(result.current.links.map((l) => l.id)).toEqual(["link-perfil-b"]),
    );
    const readsBefore = mocks.getProfileLinks.mock.calls.length;

    await act(async () => {
      createA.resolve({ success: true });
      await createPromise;
    });

    // Sem reload do perfil antigo: nenhuma leitura nova e lista de B intacta.
    expect(mocks.getProfileLinks.mock.calls.length).toBe(readsBefore);
    expect(result.current.links.map((l) => l.id)).toEqual(["link-perfil-b"]);
  });

  it("refetch com erro no mesmo perfil preserva a última lista conhecida", async () => {
    mocks.getProfileLinks
      .mockResolvedValueOnce([link("link-a", "perfil-a")])
      .mockRejectedValueOnce(new Error("rede caiu"));

    const { result } = renderHook(() => useProfileLinks("perfil-a"));
    await waitFor(() =>
      expect(result.current.links.map((l) => l.id)).toEqual(["link-a"]),
    );

    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.links.map((l) => l.id)).toEqual(["link-a"]);
  });
});
