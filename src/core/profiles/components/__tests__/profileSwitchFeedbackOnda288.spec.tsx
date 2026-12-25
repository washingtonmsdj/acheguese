import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  switchProfile: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock("react-router-dom", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/conta">{children}</a>,
  useNavigate: () => vi.fn(),
}));

const personal = {
  id: "profile-personal",
  user_id: "user-1",
  display_name: "Pessoa",
  handle: "pessoa",
  avatar_url: null,
  profile_type: "personal",
};
const business = {
  id: "profile-business",
  user_id: "user-1",
  display_name: "Empresa",
  handle: "empresa",
  avatar_url: null,
  profile_type: "business",
};

vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({
    activeProfile: personal,
    contextualProfile: null,
    effectiveProfile: personal,
    allProfiles: [personal, business],
    switchProfile: mocks.switchProfile,
    loading: false,
  }),
}));

vi.mock("../../hooks/useModuleProfile", () => ({
  useModuleProfile: () => ({
    profile: null,
    profiles: [personal, business],
    state: "select",
    selectProfile: mocks.switchProfile,
  }),
}));

vi.mock("@/shared/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children: ReactNode;
    onClick?: () => void;
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
}));

vi.mock("@/shared/components/ui/avatar", () => ({
  Avatar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AvatarImage: () => null,
  AvatarFallback: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));

vi.mock("@/shared/components/ui/button", () => ({
  Button: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({
    profile: { addresses: "/conta/enderecos", notifications: "/conta/avisos" },
    business: { create: "/empresas/nova" },
  }),
}));

vi.mock("@/core/business/services/BusinessUrlService", () => ({
  BusinessUrlService: { getCanonicalUrl: () => "/empresa" },
}));

vi.mock("../../hooks/useContaWorkspace", () => ({
  useContaWorkspace: () => ({
    profile: personal,
    context: null,
    identity: null,
    account: null,
    stats: null,
    operations: null,
    roles: [],
    businessModules: [],
    loading: false,
    error: null,
    activeRide: null,
    hasActiveRide: false,
    verificationStatus: "not_requested",
    verificationRejectionReason: null,
    notifications: { unread: 0 },
    favorites: null,
    handleAvatarChange: vi.fn(),
    refreshWorkspace: vi.fn(),
  }),
}));

import { MultiProfileSwitcher } from "../MultiProfileSwitcher";
import { ModuleProfileGate } from "../ModuleProfileGate";
import { useProfileHub } from "../../hooks/useProfileHub";

describe("onda288 troca de perfil sem sucesso falso", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("switcher: switchProfile false anuncia erro, nunca sucesso", async () => {
    mocks.switchProfile.mockResolvedValue(false);
    render(<MultiProfileSwitcher />);
    fireEvent.click(screen.getByText("Empresa"));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("switcher: switchProfile true anuncia sucesso", async () => {
    mocks.switchProfile.mockResolvedValue(true);
    render(<MultiProfileSwitcher />);
    fireEvent.click(screen.getByText("Empresa"));
    await waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Perfil global: Empresa"),
    );
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it("gate: selectProfile false anuncia erro, nunca sucesso", async () => {
    mocks.switchProfile.mockResolvedValue(false);
    render(
      <ModuleProfileGate type="business" createPath="/nova" createLabel="Criar">
        {() => <div>ok</div>}
      </ModuleProfileGate>,
    );
    fireEvent.click(screen.getByText("Empresa"));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("hub: switchProfile false anuncia erro em vez de silêncio", async () => {
    mocks.switchProfile.mockResolvedValue(false);
    const { result } = renderHook(() => useProfileHub());
    await result.current.handleSwitchProfile(business.id);
    expect(mocks.toastError).toHaveBeenCalledTimes(1);
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it("hub: switchProfile true anuncia sucesso", async () => {
    mocks.switchProfile.mockResolvedValue(true);
    const { result } = renderHook(() => useProfileHub());
    await result.current.handleSwitchProfile(business.id);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Perfil ativo alterado");
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
