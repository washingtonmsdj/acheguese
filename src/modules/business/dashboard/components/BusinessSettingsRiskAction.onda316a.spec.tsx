import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let context: {
  businessId: string;
  business: { name: string; status: string; profile_id: string };
};
let access: {
  permissions: { role?: string };
  loading: boolean;
  error: string | null;
  checkedProfileId: string | null;
  refetch: () => Promise<void>;
};

const deleteBusiness = vi.fn(async () => undefined);
const invalidateQueries = vi.fn(async () => undefined);
const toastSuccess = vi.fn();
const toastError = vi.fn();
let confirmImpl: () => Promise<boolean> = async () => true;
const confirm = vi.fn(() => confirmImpl());

vi.mock("../businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => context,
}));
vi.mock("@/core/business/hooks/useDashboardAccess", () => ({
  useDashboardAccess: () => access,
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { deleteBusiness: (id: string) => deleteBusiness(id) },
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries }),
}));
vi.mock("sonner", () => ({
  toast: {
    success: (message: string) => toastSuccess(message),
    error: (message: string) => toastError(message),
  },
}));
vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({ confirm, ConfirmDialog: () => null }),
}));

import { BusinessSettingsRiskAction } from "./BusinessSettingsRiskAction";

function setBusiness(id: string, name: string, status = "active") {
  context = {
    businessId: id,
    business: { name, status, profile_id: `perfil-${id}` },
  };
  access = {
    permissions: { role: "owner" },
    loading: false,
    error: null,
    checkedProfileId: `perfil-${id}`,
    refetch: vi.fn(async () => undefined),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  confirmImpl = async () => true;
  setBusiness("empresa-a", "Padaria A");
});

describe("BusinessSettingsRiskAction (onda 316A)", () => {
  it("erro ao verificar permissão é erro visível com retry, nunca seção ausente", () => {
    access = {
      permissions: {},
      loading: false,
      error: "Identity service unavailable",
      checkedProfileId: "perfil-empresa-a",
      refetch: vi.fn(async () => undefined),
    };
    render(<BusinessSettingsRiskAction />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Desativar empresa" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(access.refetch).toHaveBeenCalledTimes(1);
  });

  it("confirmar após trocar de empresa não desativa a empresa anterior", async () => {
    let resolveConfirm!: (value: boolean) => void;
    confirmImpl = () =>
      new Promise<boolean>((resolve) => {
        resolveConfirm = resolve;
      });
    const { rerender } = render(<BusinessSettingsRiskAction />);
    fireEvent.click(screen.getByRole("button", { name: "Desativar empresa" }));
    setBusiness("empresa-b", "Mercado B");
    rerender(<BusinessSettingsRiskAction />);
    resolveConfirm(true);
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(deleteBusiness).not.toHaveBeenCalled();
  });

  it("proprietário desativa e o sucesso nomeia a empresa desativada", async () => {
    render(<BusinessSettingsRiskAction />);
    fireEvent.click(screen.getByRole("button", { name: "Desativar empresa" }));
    await waitFor(() => expect(deleteBusiness).toHaveBeenCalledWith("empresa-a"));
    expect(toastSuccess).toHaveBeenCalledWith("Empresa Padaria A desativada.");
  });

  it("não proprietário sem erro não vê área de risco nem alerta", () => {
    access = { ...access, permissions: { role: "admin" } };
    const { container } = render(<BusinessSettingsRiskAction />);
    expect(container.firstChild).toBeNull();
  });
});
