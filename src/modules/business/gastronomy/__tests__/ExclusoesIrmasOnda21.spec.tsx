import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NeighborhoodManager } from "../components/delivery/NeighborhoodManager";
import DeliveryAreaPage from "../pages/DeliveryAreaPage";

const mocks = vi.hoisted(() => ({
  addNeighborhood: vi.fn(),
  deleteNeighborhood: vi.fn(),
  createArea: vi.fn(),
  updateArea: vi.fn(),
  deleteArea: vi.fn(),
}));

vi.mock("../hooks", () => ({
  useDeliveryNeighborhoods: () => ({
    neighborhoods: [
      { id: "nb-1", neighborhood_name: "Centro", city: "Salvador", state: "BA" },
    ],
    isLoading: false,
    addNeighborhood: mocks.addNeighborhood,
    addNeighborhoodAsync: mocks.addNeighborhood,
    deleteNeighborhood: mocks.deleteNeighborhood,
    deleteNeighborhoodAsync: mocks.deleteNeighborhood,
    isAdding: false,
    isDeleting: false,
  }),
  useDeliveryAreas: () => ({
    areas: [{ id: "area-1", name: "Centro" }],
    isLoading: false,
    createArea: mocks.createArea,
    createAreaAsync: mocks.createArea,
    updateArea: mocks.updateArea,
    updateAreaAsync: mocks.updateArea,
    deleteArea: mocks.deleteArea,
    deleteAreaAsync: mocks.deleteArea,
    isCreating: false,
    isUpdating: false,
    isDeleting: false,
  }),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({ businessDataId: "biz-1" }),
}));

vi.mock("../components/delivery/DeliveryAreaCard", () => ({
  DeliveryAreaCard: ({ area, onDelete }: { area: { id: string }; onDelete: (id: string) => void }) => (
    <button onClick={() => onDelete(area.id)}>Excluir área</button>
  ),
}));
vi.mock("../components/delivery/DeliveryAreaForm", () => ({
  DeliveryAreaForm: ({ onSave }: { onSave: (d: { name: string; delivery_fee: number }) => void }) => (
    <button onClick={() => onSave({ name: "Nova", delivery_fee: 5 })}>Salvar área</button>
  ),
}));
vi.mock("../components/delivery/DeliverySummaryWidget", () => ({
  DeliverySummaryWidget: () => null,
}));

/**
 * Onda 21 (Gastronomia B) — exclusões/escritores irmãos do ExceptionsManager
 * (O20-D3, I-E5): DeliveryArea/Menu/Neighborhood fechavam diálogo/formulário
 * antes do resultado (mutate fire-and-forget). Falha = falso sucesso visual e
 * formulário perdido. Correção: variantes *Async (padrão createItemAsync já
 * existente) aguardadas; só fecha/limpa após sucesso; diálogo assíncrono da
 * onda 20 mantém aberto p/ retry na falha.
 */
const area = {
  id: "area-1",
  name: "Centro",
  delivery_fee: 5,
  minimum_order_value: 20,
  estimated_time_min: 40,
} as never;

describe("NeighborhoodManager — só limpa/fecha após sucesso", () => {
  beforeEach(() => vi.resetAllMocks());

  const openFormAndFill = () => {
    render(<NeighborhoodManager area={area} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Bairro/ }));
    fireEvent.change(screen.getByLabelText(/Nome do Bairro/), { target: { value: "Pituba" } });
    fireEvent.change(screen.getByLabelText(/Cidade/), { target: { value: "Salvador" } });
    fireEvent.change(screen.getByLabelText(/Estado/), { target: { value: "BA" } });
  };

  it("falha ao adicionar preserva formulário e valores", async () => {
    mocks.addNeighborhood.mockRejectedValue(new Error("boom"));
    openFormAndFill();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Bairro" }));
    await waitFor(() => expect(mocks.addNeighborhood).toHaveBeenCalled());
    expect(screen.getByLabelText(/Nome do Bairro/)).toHaveProperty("value", "Pituba");
  });

  it("sucesso ao adicionar limpa e fecha o formulário", async () => {
    mocks.addNeighborhood.mockResolvedValue({ id: "nb-2" });
    openFormAndFill();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Bairro" }));
    await waitFor(() => expect(screen.queryByLabelText(/Nome do Bairro/)).toBeNull());
  });

  it("falha ao remover mantém o diálogo aberto p/ tentar de novo", async () => {
    mocks.deleteNeighborhood.mockRejectedValue(new Error("boom"));
    render(<NeighborhoodManager area={area} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir bairro Centro" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remover bairro" }));
    await waitFor(() => expect(mocks.deleteNeighborhood).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Remover bairro" })).toBeTruthy();
  });
});

describe("DeliveryAreaPage — só fecha após sucesso", () => {
  beforeEach(() => vi.resetAllMocks());

  it("falha ao excluir mantém o diálogo aberto", async () => {
    mocks.deleteArea.mockRejectedValue(new Error("boom"));
    render(<DeliveryAreaPage />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir área" }));
    fireEvent.click(await screen.findByRole("button", { name: "Deletar área" }));
    await waitFor(() => expect(mocks.deleteArea).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Deletar área" })).toBeTruthy();
  });

  it("sucesso ao excluir fecha o diálogo", async () => {
    mocks.deleteArea.mockResolvedValue(true);
    render(<DeliveryAreaPage />);
    fireEvent.click(screen.getByRole("button", { name: "Excluir área" }));
    fireEvent.click(await screen.findByRole("button", { name: "Deletar área" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Deletar área" })).toBeNull(),
    );
  });

  it("falha ao criar mantém o formulário aberto", async () => {
    mocks.createArea.mockRejectedValue(new Error("boom"));
    render(<DeliveryAreaPage />);
    fireEvent.click(screen.getByRole("button", { name: /Nova Área/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(mocks.createArea).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Salvar área" })).toBeTruthy();
  });
});

describe("MenuManagementPage + hooks — contrato *Async aguardado", () => {
  const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../../..");
  const read = (p: string) => readFileSync(resolve(repoRoot, p), "utf8");

  it("hooks expõem variantes Async das exclusões/escritores irmãos", () => {
    expect(read("src/modules/business/gastronomy/hooks/useMenuCategories.ts"))
      .toContain("deleteCategoryAsync: deleteMutation.mutateAsync");
    expect(read("src/modules/business/gastronomy/hooks/useMenuCategories.ts"))
      .toContain("createCategoryAsync: createMutation.mutateAsync");
    expect(read("src/modules/business/gastronomy/hooks/useMenuItems.ts"))
      .toContain("deleteItemAsync: deleteMutation.mutateAsync");
    expect(read("src/modules/business/gastronomy/hooks/useDeliveryAreas.ts"))
      .toContain("deleteAreaAsync: deleteAreaMutation.mutateAsync");
    expect(read("src/modules/business/gastronomy/hooks/useDeliveryNeighborhoods.ts"))
      .toContain("deleteNeighborhoodAsync: deleteNeighborhoodMutation.mutateAsync");
  });

  it("página do cardápio aguarda e só fecha no sucesso", () => {
    const page = read("src/modules/business/gastronomy/pages/MenuManagementPage.tsx");
    expect(page).toContain("await deleteCategoryAsync(categoryToDelete)");
    expect(page).toContain("await deleteItemAsync(itemToDelete)");
    expect(page).toContain("await createCategoryAsync(values)");
    expect(page).not.toContain("deleteCategory(categoryToDelete);");
    expect(page).not.toContain("deleteItem(itemToDelete);");
  });
});
