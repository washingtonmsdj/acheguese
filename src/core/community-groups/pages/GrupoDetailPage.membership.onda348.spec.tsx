import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const joinMutate = vi.fn();
const leaveMutate = vi.fn();
const refetch = vi.fn();
let isMember = false;

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ id: "group-1" }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({
    community: { groups: "/grupos", groupDetail: (id: string) => `/grupos/${id}` },
  }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "profile-1" } }),
}));
vi.mock("@/core/community-experience/access", () => ({
  CommunityPortalGate: () => null,
  useCommunityAccess: () => ({
    isLoading: false,
    can: { join_group: true, moderate: false, send_message: true },
  }),
}));
vi.mock("@/core/community-groups/hooks/useGroups", () => ({
  useGroupDetail: () => ({
    group: {
      id: "group-1",
      name: "Vizinhos",
      is_private: false,
      posting_policy: "members",
      join_policy: "open",
    },
    members: [],
    isMember,
    userRole: isMember ? "member" : null,
    loading: false,
    refetch,
  }),
}));
vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useJoinGroup: () => ({ mutateAsync: joinMutate }),
  useLeaveGroup: () => ({ mutateAsync: leaveMutate }),
  useUpdateGroupMemberRole: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@/core/routing/components/TerritorialLayout", () => ({
  useTerritorialContext: () => ({ resolved: null, activeMemberIds: [] }),
}));
vi.mock("./GrupoDetailChat", () => ({ GrupoDetailChat: () => null }));
vi.mock("./GrupoDetailInfoPanel", () => ({ GrupoDetailInfoPanel: () => null }));
vi.mock("./GrupoDetailMembersPanel", () => ({ GrupoDetailMembersPanel: () => null }));

import GrupoDetailPage from "./GrupoDetailPage";

function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("GrupoDetailPage entrar/sair single-flight (onda 348B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isMember = false;
  });

  it("duplo clique em Entrar dispara uma mutação e desabilita em voo", async () => {
    const gate = deferred();
    joinMutate.mockReturnValue(gate.promise);
    render(<GrupoDetailPage />);

    const button = screen.getByRole("button", { name: /entrar/i });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(joinMutate).toHaveBeenCalledTimes(1);
    expect(joinMutate).toHaveBeenCalledWith("group-1");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");

    await act(async () => gate.resolve());
    expect(button).not.toBeDisabled();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("duplo clique em Sair dispara uma mutação; falha libera o botão", async () => {
    isMember = true;
    const gate = deferred();
    leaveMutate.mockReturnValue(gate.promise);
    render(<GrupoDetailPage />);

    const button = screen.getByRole("button", { name: /sair/i });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(leaveMutate).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();

    await act(async () => gate.reject(new Error("rede")));
    expect(button).not.toBeDisabled();
    expect(refetch).not.toHaveBeenCalled();
  });
});
