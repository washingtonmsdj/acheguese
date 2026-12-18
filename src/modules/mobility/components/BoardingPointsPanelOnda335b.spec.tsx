import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  query: { data: [] as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  submit: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: () => mocks.query }));
vi.mock("@/core/mobility/services", () => ({
  BoardingPointService: {
    listRecentFrequentPoints: vi.fn(),
    submitSuggestion: (...args: unknown[]) => mocks.submit(...args),
  },
}));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError, info: mocks.toastInfo },
}));

import { BoardingPointsPanel } from "./BoardingPointsPanel";

const point = (over: Record<string, unknown> = {}) => ({
  id: "loc-1",
  name: "Café Central",
  description: "Ponto recorrente",
  type: "cafe",
  address: "Rua A, 10",
  rides_count: 3,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query = { data: [], isLoading: false, isError: false, refetch: vi.fn() };
});

describe("BoardingPointsPanel onda335b (passageiro)", () => {
  it("filtros cobrem cafe e outro (todas as categorias do SSOT)", () => {
    mocks.query.data = [
      point(),
      point({ id: "loc-2", name: "Loja da Esquina", type: "outro", address: "Rua B, 20" }),
    ];
    render(<BoardingPointsPanel selectable onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cafés" }));
    expect(screen.getByText("Café Central")).toBeTruthy();
    expect(screen.queryByText("Loja da Esquina")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Outros" }));
    expect(screen.getByText("Loja da Esquina")).toBeTruthy();
    expect(screen.queryByText("Café Central")).toBeNull();
  });

  it("ponto fora do contrato vira erro com retry, sem crash nem vazio afirmado", () => {
    mocks.query.data = [point({ type: "desconhecido", rides_count: Number.NaN })];
    render(<BoardingPointsPanel />);
    expect(screen.getByText(/Não foi possível carregar os pontos/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(screen.queryByText(/Nenhum ponto/)).toBeNull();
  });

  it("id duplicado nao deixa selecionar ponto ambiguo: erro fail-closed", () => {
    mocks.query.data = [point(), point({ name: "Outro Café" })];
    render(<BoardingPointsPanel selectable onSelect={vi.fn()} />);
    expect(screen.getByText(/Não foi possível carregar os pontos/)).toBeTruthy();
    expect(screen.queryByText("Café Central")).toBeNull();
  });

  it("vazio e declarado so dentro da amostra recente, nao como fato absoluto", () => {
    mocks.query.data = [point()];
    render(<BoardingPointsPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Escolas" }));
    expect(
      screen.getByText(/Nenhum ponto nesta categoria entre os mais recorrentes recentes/),
    ).toBeTruthy();
  });

  it("sugestao: accepted fora do contrato nao vira sucesso e preserva o texto", async () => {
    mocks.submit.mockResolvedValue({ accepted: "false" });
    render(<BoardingPointsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Sugerir ponto/ }));
    fireEvent.change(screen.getByPlaceholderText("Nome do ponto"), {
      target: { value: "Praça Nova" },
    });
    fireEvent.change(screen.getByPlaceholderText("Endereço ou referência"), {
      target: { value: "Rua C" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar sugestão" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
    expect((screen.getByPlaceholderText("Nome do ponto") as HTMLInputElement).value).toBe(
      "Praça Nova",
    );
  });

  it("sugestao: duplo clique no mesmo tick envia uma vez; sucesso provado limpa", async () => {
    let resolveSubmit: (value: { accepted: boolean }) => void = () => undefined;
    mocks.submit.mockReturnValue(
      new Promise<{ accepted: boolean }>((resolve) => {
        resolveSubmit = resolve;
      }),
    );
    render(<BoardingPointsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Sugerir ponto/ }));
    fireEvent.change(screen.getByPlaceholderText("Nome do ponto"), {
      target: { value: "Praça Nova" },
    });
    fireEvent.change(screen.getByPlaceholderText("Endereço ou referência"), {
      target: { value: "Rua C" },
    });
    const send = screen.getByRole("button", { name: "Enviar sugestão" });
    fireEvent.click(send);
    fireEvent.click(send);
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    resolveSubmit({ accepted: true });
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledTimes(1));
  });
});
