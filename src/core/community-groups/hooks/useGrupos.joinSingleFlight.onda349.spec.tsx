import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { joinGroup, invalidateQueries, toastSuccess, toastError, session } = vi.hoisted(() => ({
  joinGroup: vi.fn(),
  invalidateQueries: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  session: { activeProfile: { id: "profile-1" } as { id: string } | null },
}));

vi.mock("@tanstack/react-query", () => ({
  useInfiniteQuery: () => ({
    data: { pages: [] },
    isLoading: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError, info: vi.fn() },
}));
vi.mock("@/core/community-groups/services/CommunityGroupsService", () => ({
  CommunityGroupsService: { getGroupsPage: vi.fn(), createGroup: vi.fn() },
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: session.activeProfile }),
}));
vi.mock("@/core/social/services/SocialGroupInteractionsService", () => ({
  SocialGroupInteractionsService: { joinGroup },
}));
vi.mock("react-router-dom", () => ({ useNavigate: () => vi.fn() }));

import { useGrupos } from "./useGrupos";
import { GruposList } from "@/shared/components/grupos/GruposList";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("entrar no grupo pela lista single-flight (onda 349B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.activeProfile = { id: "profile-1" };
  });

  it("duplo clique no mesmo grupo dispara uma mutação; sucesso só após ack", async () => {
    const gate = deferred<{ success: boolean }>();
    joinGroup.mockReturnValue(gate.promise);
    const { result } = renderHook(() => useGrupos());

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.handleJoin("group-1", "open");
      second = result.current.handleJoin("group-1", "open");
    });

    expect(joinGroup).toHaveBeenCalledTimes(1);
    expect(joinGroup).toHaveBeenCalledWith("group-1");
    expect(result.current.joiningGroupIds.has("group-1")).toBe(true);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(invalidateQueries).not.toHaveBeenCalled();

    await act(async () => {
      gate.resolve({ success: true });
      await Promise.all([first, second]);
    });

    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(invalidateQueries).toHaveBeenCalled();
    expect(result.current.joiningGroupIds.has("group-1")).toBe(false);
  });

  it("outro grupo não fica travado; falha e exceção liberam sem sucesso falso", async () => {
    const gateA = deferred<{ success: boolean; error?: string }>();
    const gateB = deferred<{ success: boolean; error?: string }>();
    joinGroup.mockReturnValueOnce(gateA.promise).mockReturnValueOnce(gateB.promise);
    const { result } = renderHook(() => useGrupos());

    let a!: Promise<void>;
    let b!: Promise<void>;
    act(() => {
      a = result.current.handleJoin("group-1", "open");
      b = result.current.handleJoin("group-2", "open");
    });
    expect(joinGroup).toHaveBeenCalledTimes(2);

    await act(async () => {
      gateA.resolve({ success: false, error: "negado" });
      gateB.reject(new Error("rede"));
      await Promise.all([a, b]);
    });

    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(2);
    expect(result.current.joiningGroupIds.size).toBe(0);
  });

  it("trocar de perfil não herda a trava nem recebe o sucesso do perfil anterior", async () => {
    const gate = deferred<{ success: boolean }>();
    joinGroup.mockReturnValueOnce(gate.promise).mockResolvedValueOnce({ success: true });
    const { result, rerender } = renderHook(() => useGrupos());

    let first!: Promise<void>;
    act(() => {
      first = result.current.handleJoin("group-1", "open");
    });
    expect(result.current.joiningGroupIds.has("group-1")).toBe(true);

    session.activeProfile = { id: "profile-2" };
    rerender();
    expect(result.current.joiningGroupIds.has("group-1")).toBe(false);

    await act(async () => {
      await result.current.handleJoin("group-1", "open");
    });
    expect(joinGroup).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenCalledTimes(1);

    await act(async () => {
      gate.resolve({ success: true });
      await first;
    });
    // Ack do perfil anterior não vira sucesso falso no perfil atual.
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it("lista desabilita só o botão em voo, com aria-busy, e clique não redispara", () => {
    const onJoin = vi.fn();
    const group = (id: string, name: string) => ({
      id,
      name,
      category: null,
      created_at: "2026-12-01T00:00:00.000Z",
      members_count: 3,
      is_private: false,
      is_member: false,
      join_policy: "open",
    });
    render(
      <GruposList
        groups={[group("group-1", "Vizinhos"), group("group-2", "Futebol")]}
        isLoading={false}
        tab="todos"
        getGroupHref={(id) => `/grupos/${id}`}
        onJoin={onJoin}
        joiningGroupIds={new Set(["group-1"])}
        onTabChange={vi.fn()}
      />,
    );

    const buttons = screen.getAllByRole("button", { name: /entr/i });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toBeDisabled();
    expect(buttons[0]).toHaveAttribute("aria-busy", "true");
    fireEvent.click(buttons[0]);
    expect(onJoin).not.toHaveBeenCalled();

    expect(buttons[1]).not.toBeDisabled();
    fireEvent.click(buttons[1]);
    expect(onJoin).toHaveBeenCalledTimes(1);
    expect(onJoin.mock.calls[0][1]).toBe("group-2");
  });
});
