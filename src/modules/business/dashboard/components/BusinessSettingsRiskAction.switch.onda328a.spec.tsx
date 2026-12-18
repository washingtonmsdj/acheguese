import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  ctx: { current: null as null | { businessId: string; business: Record<string, unknown>; publicUrl: null } },
  confirm: vi.fn(),
  deleteBusiness: vi.fn(),
  invalidate: vi.fn(async () => undefined),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("../businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => mocks.ctx.current,
}));
vi.mock("@/core/business/hooks/useDashboardAccess", () => ({
  useDashboardAccess: (profileId: string) => ({
    permissions: { role: "owner" },
    loading: false,
    error: null,
    checkedProfileId: profileId,
  }),
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { deleteBusiness: mocks.deleteBusiness },
}));
vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({ confirm: mocks.confirm, ConfirmDialog: () => null }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

import { BusinessSettingsRiskAction } from "./BusinessSettingsRiskAction";

function setBusiness(id: string) {
  mocks.ctx.current = {
    businessId: id,
    business: { id, profile_id: `profile-${id}`, name: `Empresa ${id}`, status: "active" },
    publicUrl: null,
  };
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const button = () => screen.getByRole("button", { name: /Desativar empresa|Aguarde/ });

describe("onda328a desativar não vaza entre empresas", () => {
  beforeEach(() => { vi.clearAllMocks(); setBusiness("a"); });

  it("troca durante a confirmação aborta: não desativa a A vendo a B", async () => {
    const d = deferred<boolean>();
    mocks.confirm.mockReturnValueOnce(d.promise);
    const { rerender } = render(<BusinessSettingsRiskAction />);
    fireEvent.click(button());
    setBusiness("b"); rerender(<BusinessSettingsRiskAction />);
    await act(async () => { d.resolve(true); });
    expect(mocks.deleteBusiness).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(button()).not.toBeDisabled();
  });

  it("troca durante a desativação: B livre, sucesso da A não anuncia na B", async () => {
    mocks.confirm.mockResolvedValueOnce(true);
    const d = deferred<void>();
    mocks.deleteBusiness.mockReturnValueOnce(d.promise);
    const { rerender } = render(<BusinessSettingsRiskAction />);
    fireEvent.click(button());
    await act(async () => undefined);
    expect(mocks.deleteBusiness).toHaveBeenCalledWith("a");
    setBusiness("b"); rerender(<BusinessSettingsRiskAction />);
    expect(button()).not.toBeDisabled();
    await act(async () => { d.resolve(); });
    expect(mocks.invalidate).toHaveBeenCalledWith({ queryKey: ["business", "a"] });
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect(button()).not.toBeDisabled();
  });

  it("sem troca: sucesso anuncia e botão volta; erro anuncia", async () => {
    mocks.confirm.mockResolvedValue(true);
    mocks.deleteBusiness.mockResolvedValueOnce(undefined);
    render(<BusinessSettingsRiskAction />);
    fireEvent.click(button());
    await act(async () => undefined);
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Empresa Empresa a desativada.");
    expect(button()).not.toBeDisabled();

    mocks.deleteBusiness.mockRejectedValueOnce(new Error("x"));
    fireEvent.click(button());
    await act(async () => undefined);
    expect(mocks.toastError).toHaveBeenCalled();
    expect(button()).not.toBeDisabled();
  });
});
