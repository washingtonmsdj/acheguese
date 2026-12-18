import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminCommunityAlertsTable } from "../AdminCommunityAlertsTable";
import type { AlertAdminItem } from "../AdminCommunityAlerts.types";

const baseAlert: AlertAdminItem = {
  id: "a1",
  category: "alagamento_deslizamento",
  neighborhood_display: "Orla",
  city: "Salvador",
  description: "Rua alagada",
  status: "ativo",
  under_review: true,
  report_count: 3,
  created_at: "2026-12-18T10:00:00.000Z",
};

function renderTable(
  alertsData:
    | { data?: AlertAdminItem[]; page: number; totalPages: number }
    | undefined,
  overrides: Partial<Parameters<typeof AdminCommunityAlertsTable>[0]> = {},
) {
  const props = {
    alertsData,
    isLoading: false,
    page: 1,
    isClearingReview: false,
    isEndingAlert: false,
    onPageChange: vi.fn(),
    onClearReview: vi.fn(),
    onEndAlert: vi.fn(),
    onOpenRemoveDialog: vi.fn(),
    ...overrides,
  };
  render(<AdminCommunityAlertsTable {...props} />);
  return props;
}

describe("AdminCommunityAlertsTable onda344", () => {
  it("sem leitura é erro dito, não tabela vazia nem vazio provado", () => {
    renderTable(undefined);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Não foi possível carregar os alertas/,
    );
    expect(screen.queryByText(/Nenhum alerta encontrado/)).toBeNull();
  });

  it("vazio provado diz vazio, sem alerta de erro", () => {
    renderTable({ data: [], page: 1, totalPages: 1 });
    expect(screen.getByText(/Nenhum alerta encontrado/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("status/categoria fora do contrato não viram Ativo nem célula em branco", () => {
    renderTable({
      data: [
        {
          ...baseAlert,
          category: "categoria_nova" as AlertAdminItem["category"],
          status: "pendente" as AlertAdminItem["status"],
        },
      ],
      page: 1,
      totalPages: 1,
    });
    // Fallback SSOT fail-closed (getAlertStatusLabel/getAlertCategoryLabel):
    // desconhecido nao vira Ativo nem celula em branco/slug cru.
    expect(screen.getByText("Encerrado")).toBeTruthy();
    expect(screen.queryByText("Ativo")).toBeNull();
    expect(screen.getByText("Alerta")).toBeTruthy();
    expect(screen.queryByText("categoria_nova")).toBeNull();
  });

  it("report_count inválido não vira 0 e data inválida não derruba a página", () => {
    renderTable({
      data: [{ ...baseAlert, report_count: Number.NaN, created_at: "" }],
      page: 1,
      totalPages: 1,
    });
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText("Data desconhecida")).toBeTruthy();
    expect(screen.getByText("Rua alagada")).toBeTruthy();
  });

  it("localização/descrição ausentes são ditas, não em branco", () => {
    renderTable({
      data: [
        { ...baseAlert, neighborhood_display: " ", city: "", description: " " },
      ],
      page: 1,
      totalPages: 1,
    });
    expect(screen.getByText("Localização desconhecida")).toBeTruthy();
    expect(screen.getByText("Sem descrição")).toBeTruthy();
  });

  it("ações só-ícone têm nome acessível e disparam o id exato", () => {
    const props = renderTable({ data: [baseAlert], page: 1, totalPages: 1 });
    fireEvent.click(screen.getByRole("button", { name: /Aprovar alerta/ }));
    expect(props.onClearReview).toHaveBeenCalledWith("a1");
    fireEvent.click(screen.getByRole("button", { name: /Encerrar alerta/ }));
    expect(props.onEndAlert).toHaveBeenCalledWith("a1");
    fireEvent.click(screen.getByRole("button", { name: /Remover alerta/ }));
    expect(props.onOpenRemoveDialog).toHaveBeenCalledWith(baseAlert);
  });

  it("paginação fora do intervalo não navega para página inválida", () => {
    const props = renderTable(
      { data: [baseAlert], page: 5, totalPages: 3 },
      { page: 5 },
    );
    expect(screen.getByText(/Pagina 5 de 3/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Proxima" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Anterior" }));
    expect(props.onPageChange).toHaveBeenCalledWith(4);
  });

  it("total de páginas inválido não inventa paginação", () => {
    renderTable({ data: [baseAlert], page: 1, totalPages: Number.NaN });
    expect(screen.queryByRole("button", { name: "Proxima" })).toBeNull();
  });
});
