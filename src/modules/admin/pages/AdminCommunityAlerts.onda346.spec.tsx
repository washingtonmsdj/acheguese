import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  getStats: vi.fn(),
  getAllAlerts: vi.fn(),
  getAlertsUnderReview: vi.fn(),
  getTopReportedAlerts: vi.fn(),
  getStatsByCategory: vi.fn(),
  getBlockedTerms: vi.fn(),
  removeAlert: vi.fn(),
  clearUnderReview: vi.fn(),
  endAlert: vi.fn(),
  addBlockedTerm: vi.fn(),
  removeBlockedTerm: vi.fn(),
  toggleBlockedTerm: vi.fn(),
}));

vi.mock("@/core/admin", () => ({ adminCommunityAlertsService: service }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("./community-alerts/AdminCommunityAlertsStats", () => ({
  AdminCommunityAlertsStats: () => null,
}));
vi.mock("./community-alerts/AdminCommunityAlertsFilters", () => ({
  AdminCommunityAlertsFilters: () => null,
}));
vi.mock("./community-alerts/AdminCommunityAlertsAnalytics", () => ({
  AdminCommunityAlertsAnalytics: () => null,
}));
vi.mock("./community-alerts/AdminCommunityAlertsBlockedTerms", () => ({
  AdminCommunityAlertsBlockedTerms: () => null,
}));
vi.mock("./community-alerts/AdminCommunityAlertsReviewList", () => ({
  AdminCommunityAlertsReviewList: () => null,
}));
vi.mock("./community-alerts/AdminCommunityAlertsTable", () => ({
  AdminCommunityAlertsTable: (props: {
    onOpenRemoveDialog: (alert: { id: string }) => void;
    onClearReview: (id: string) => void;
    onEndAlert: (id: string) => void;
  }) => (
    <div>
      <button onClick={() => props.onOpenRemoveDialog({ id: "alert-a" })}>remover-a</button>
      <button onClick={() => props.onOpenRemoveDialog({ id: "alert-b" })}>remover-b</button>
      <button onClick={() => props.onClearReview("alert-a")}>aprovar-a</button>
      <button onClick={() => props.onEndAlert("alert-a")}>encerrar-a</button>
    </div>
  ),
}));

import AdminCommunityAlerts from "./AdminCommunityAlerts";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminCommunityAlerts />
    </QueryClientProvider>,
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const reasonBox = () => screen.getByPlaceholderText("Motivo da remocao...") as HTMLTextAreaElement;

beforeEach(() => {
  vi.clearAllMocks();
  service.getStats.mockResolvedValue({ underReview: 0 });
  service.getAllAlerts.mockResolvedValue({ data: [], page: 1, totalPages: 1 });
  service.getAlertsUnderReview.mockResolvedValue([]);
  service.getTopReportedAlerts.mockResolvedValue([]);
  service.getStatsByCategory.mockResolvedValue([]);
  service.getBlockedTerms.mockResolvedValue([]);
});

describe("AdminCommunityAlerts — diálogo de remoção amarrado ao alvo (onda 346A)", () => {
  it("em voo não fecha/troca/edita nem aprova/encerra em paralelo; recusa mantém rascunho; ack fecha e próximo alvo vem limpo", async () => {
    const gate = deferred<void>();
    service.removeAlert.mockReturnValueOnce(gate.promise);
    renderPage();

    fireEvent.click(await screen.findByText("remover-a"));
    fireEvent.change(reasonBox(), { target: { value: "spam confirmado" } });
    fireEvent.click(screen.getByRole("button", { name: "Remover Alerta" }));
    await waitFor(() => expect(service.removeAlert).toHaveBeenCalledWith("alert-a", "spam confirmado"));

    // Em voo: Esc, Cancelar, troca de alvo, edição e ações paralelas bloqueados.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByText("Remover Alerta", { selector: "h2" })).toBeTruthy();
    expect((screen.getByText("Cancelar") as HTMLButtonElement).disabled).toBe(true);
    expect(reasonBox().disabled).toBe(true);
    fireEvent.click(screen.getByText("remover-b"));
    fireEvent.click(screen.getByText("aprovar-a"));
    fireEvent.click(screen.getByText("encerrar-a"));
    expect(service.clearUnderReview).not.toHaveBeenCalled();
    expect(service.endAlert).not.toHaveBeenCalled();
    expect(reasonBox().value).toBe("spam confirmado");

    // Recusa do servidor: diálogo e motivo permanecem para o mesmo alvo.
    await act(async () => gate.reject(new Error("recusado")));
    await waitFor(() => expect(reasonBox().disabled).toBe(false));
    expect(reasonBox().value).toBe("spam confirmado");

    // Ack: fecha; abrir outro alvo não herda o motivo anterior.
    service.removeAlert.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Remover Alerta" }));
    await waitFor(() => expect(screen.queryByPlaceholderText("Motivo da remocao...")).toBeNull());
    expect(service.removeAlert).toHaveBeenLastCalledWith("alert-a", "spam confirmado");
    fireEvent.click(screen.getByText("remover-b"));
    expect(reasonBox().value).toBe("");
  });

  it("cancelar descarta o rascunho: reabrir o mesmo alvo vem limpo", async () => {
    renderPage();
    fireEvent.click(await screen.findByText("remover-a"));
    fireEvent.change(reasonBox(), { target: { value: "rascunho" } });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByPlaceholderText("Motivo da remocao...")).toBeNull());
    fireEvent.click(screen.getByText("remover-a"));
    expect(reasonBox().value).toBe("");
  });
});
