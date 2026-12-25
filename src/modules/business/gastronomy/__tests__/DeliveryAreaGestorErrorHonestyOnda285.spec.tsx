/**
 * Onda 285A — gestor de áreas de entrega: erro != vazio, sem
 * sucesso falso.
 *
 * Defeito: `DeliveryAreaPage` ignorava o `error` de
 * `useDeliveryAreas` (e o widget, o de `useDeliverySummary`):
 * backend fora do ar aparecia como "Nenhuma área configurada /
 * Crie sua primeira área", convidando o gestor a duplicar a
 * configuração. E `handleSaveArea` disparava `mutate` e fechava o
 * formulário imediatamente, antes do resultado: se a escrita
 * falhasse, o form já tinha sumido com os dados digitados,
 * simulando sucesso.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  areas: vi.fn(),
  summary: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useBusinessDashboardContext: () => ({ businessDataId: "biz-1" }),
}));

vi.mock("../hooks", () => ({
  useDeliveryAreas: mocks.areas,
  useDeliverySummary: mocks.summary,
}));

vi.mock("../components/delivery/DeliveryAreaCard", () => ({
  DeliveryAreaCard: ({ area }: { area: { name: string } }) => (
    <div>{area.name}</div>
  ),
}));

vi.mock("../components/delivery/DeliveryAreaForm", () => ({
  DeliveryAreaForm: ({
    onSave,
  }: {
    onSave: (data: { name: string; delivery_fee: number }) => void;
  }) => (
    <button
      type="button"
      onClick={() => onSave({ name: "Centro", delivery_fee: 5 })}
    >
      salvar-area
    </button>
  ),
}));

vi.mock("../components/delivery/NeighborhoodManager", () => ({
  NeighborhoodManager: () => <div>bairros</div>,
}));

vi.mock("@/shared/components/ConfirmActionDialog", () => ({
  ConfirmActionDialog: () => null,
}));

import DeliveryAreaPage from "../pages/DeliveryAreaPage";
import { DeliverySummaryWidget } from "../components/delivery/DeliverySummaryWidget";

function baseAreas(overrides: Record<string, unknown> = {}) {
  return {
    areas: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    createArea: vi.fn().mockResolvedValue({ id: "a1" }),
    createAreaAsync: vi.fn().mockResolvedValue({ id: "a1" }),
    updateArea: vi.fn().mockResolvedValue({ id: "a1" }),
    updateAreaAsync: vi.fn().mockResolvedValue({ id: "a1" }),
    deleteArea: vi.fn().mockResolvedValue(undefined),
    deleteAreaAsync: vi.fn().mockResolvedValue(undefined),
    isCreating: false,
    isUpdating: false,
    ...overrides,
  };
}

function baseSummary(overrides: Record<string, unknown> = {}) {
  return {
    summary: undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    totalAreas: 0,
    totalNeighborhoods: 0,
    activeAreas: 0,
    minDeliveryFee: null,
    maxDeliveryFee: null,
    avgEstimatedTime: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.summary.mockReturnValue(baseSummary());
});

describe("DeliveryAreaPage — erro != vazio", () => {
  it("falha ao carregar mostra erro com retry, não 'nenhuma área'", () => {
    const state = baseAreas({ isError: true, areas: undefined });
    mocks.areas.mockReturnValue(state);

    render(<DeliveryAreaPage />);

    expect(
      screen.getByText("Não foi possível carregar as áreas de entrega"),
    ).toBeTruthy();
    expect(screen.queryByText("Nenhuma área configurada")).toBeNull();
    expect(screen.queryByText("Criar Primeira Área")).toBeNull();

    // Dois retries na tela (resumo vazio não tem; só o da lista).
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("vazio de verdade continua mostrando o estado vazio", () => {
    mocks.areas.mockReturnValue(baseAreas());

    render(<DeliveryAreaPage />);

    expect(screen.getByText("Nenhuma área configurada")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falha ao salvar mantém o formulário aberto (sem sucesso falso)", async () => {
    const state = baseAreas({
      createAreaAsync: vi.fn().mockRejectedValue(new Error("broker down")),
    });
    mocks.areas.mockReturnValue(state);

    render(<DeliveryAreaPage />);
    fireEvent.click(screen.getByRole("button", { name: /Nova Área/ }));
    fireEvent.click(screen.getByRole("button", { name: "salvar-area" }));

    await waitFor(() => expect(state.createAreaAsync).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "salvar-area" })).toBeTruthy();
  });

  it("salvar com sucesso fecha o formulário", async () => {
    const state = baseAreas();
    mocks.areas.mockReturnValue(state);

    render(<DeliveryAreaPage />);
    fireEvent.click(screen.getByRole("button", { name: /Nova Área/ }));
    fireEvent.click(screen.getByRole("button", { name: "salvar-area" }));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "salvar-area" })).toBeNull(),
    );
    expect(screen.getByText("Nenhuma área configurada")).toBeTruthy();
  });
});

describe("DeliverySummaryWidget — erro != vazio", () => {
  it("falha ao carregar o resumo mostra erro com retry", () => {
    const state = baseSummary({ isError: true });
    mocks.summary.mockReturnValue(state);

    render(<DeliverySummaryWidget businessId="biz-1" />);

    expect(
      screen.getByText("Não foi possível carregar o resumo das áreas de entrega"),
    ).toBeTruthy();
    expect(screen.queryByText("Nenhuma área configurada ainda")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("resumo vazio de verdade continua mostrando o estado vazio", () => {
    mocks.summary.mockReturnValue(baseSummary());

    render(<DeliverySummaryWidget businessId="biz-1" />);

    expect(screen.getByText("Nenhuma área configurada ainda")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
