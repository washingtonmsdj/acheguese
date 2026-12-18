import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refreshWorkspace: vi.fn(),
  navigate: vi.fn(),
  hub: {
    loading: false,
    error: null as Error | null,
    businessModules: [] as Array<{ businessId: string }>,
    identity: null as null | { reputation?: { is_moderator?: boolean } },
  },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/core/profiles/hooks/useProfileHub", () => ({
  useProfileHub: () => ({
    ...mocks.hub,
    refreshWorkspace: mocks.refreshWorkspace,
  }),
}));

import CentralHubPage from "../CentralHubPage";

describe("Central hub read truthfulness", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hub.loading = false;
    mocks.hub.error = null;
    mocks.hub.businessModules = [];
    mocks.hub.identity = null;
  });

  it("shows a retryable error instead of the fake empty create state", () => {
    mocks.hub.error = new Error("workspace read failed");
    render(<CentralHubPage businessEnabled />);

    expect(screen.getByRole("alert")).toBeVisible();
    expect(
      screen.getByText("Não foi possível carregar suas empresas"),
    ).toBeVisible();
    expect(screen.queryByText("Cadastre sua empresa")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /criar empresa/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(mocks.refreshWorkspace).toHaveBeenCalledTimes(1);
  });

  it("does not offer creation while the workspace is still loading", () => {
    mocks.hub.loading = true;
    render(<CentralHubPage businessEnabled />);

    expect(
      screen.getByRole("status", { name: "Carregando suas empresas" }),
    ).toBeVisible();
    expect(screen.queryByText("Cadastre sua empresa")).not.toBeInTheDocument();
  });

  it("keeps the real empty state after a successful empty read", () => {
    render(<CentralHubPage businessEnabled />);

    expect(screen.getByText("Cadastre sua empresa")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("labels the business count as linked, not unverified active", () => {
    mocks.hub.businessModules = [{ businessId: "b1" }, { businessId: "b2" }];
    render(<CentralHubPage businessEnabled />);

    expect(screen.getByText("2 vinculada(s)")).toBeVisible();
    expect(screen.queryByText(/ativa\(s\)/)).not.toBeInTheDocument();
    expect(screen.queryByText("Cadastre sua empresa")).not.toBeInTheDocument();
  });
});
