import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({
  getStats: vi.fn(),
  getAllIssues: vi.fn(),
  getIssuesUnderReview: vi.fn(),
  getTopSupportedIssues: vi.fn(),
  removeIssue: vi.fn(),
  updateStatus: vi.fn(),
  clearUnderReview: vi.fn(),
}));

vi.mock("@/core/admin", () => ({ adminCommunityIssuesService: service }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("./community-issues/AdminCommunityIssuesStats", () => ({
  AdminCommunityIssuesStats: () => null,
}));
vi.mock("./community-issues/AdminCommunityIssuesFilters", () => ({
  AdminCommunityIssuesFilters: () => null,
}));
vi.mock("./community-issues/AdminCommunityIssuesAnalytics", () => ({
  AdminCommunityIssuesAnalytics: () => null,
}));
vi.mock("./community-issues/AdminCommunityIssuesReviewList", () => ({
  AdminCommunityIssuesReviewList: () => null,
}));
vi.mock("./community-issues/AdminCommunityIssuesTable", () => ({
  AdminCommunityIssuesTable: (props: {
    onOpenRemoveDialog: (issue: { id: string }) => void;
    onOpenStatusDialog: (issue: { id: string }) => void;
    onClearReview: (id: string) => void;
  }) => (
    <div>
      <button onClick={() => props.onOpenRemoveDialog({ id: "issue-a" })}>remover-a</button>
      <button onClick={() => props.onOpenRemoveDialog({ id: "issue-b" })}>remover-b</button>
      <button onClick={() => props.onOpenStatusDialog({ id: "issue-a" })}>status-a</button>
      <button onClick={() => props.onOpenStatusDialog({ id: "issue-b" })}>status-b</button>
      <button onClick={() => props.onClearReview("issue-a")}>aprovar-a</button>
    </div>
  ),
}));

vi.mock("@/shared/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<{
    value: string;
    disabled?: boolean;
    onValueChange: (value: string) => void;
  }>({ value: "", onValueChange: () => undefined });
  return {
    Select: (props: {
      value: string;
      disabled?: boolean;
      onValueChange: (value: string) => void;
      children: React.ReactNode;
    }) => <Ctx.Provider value={props}>{props.children}</Ctx.Provider>,
    SelectTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SelectValue: () => {
      const ctx = React.useContext(Ctx);
      return <span>{ctx.value || "sem-status"}</span>;
    },
    SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const ctx = React.useContext(Ctx);
      return (
        <button disabled={ctx.disabled} onClick={() => ctx.onValueChange(value)}>
          {children}
        </button>
      );
    },
  };
});

import AdminCommunityIssues from "./AdminCommunityIssues";

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminCommunityIssues />
    </QueryClientProvider>,
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  service.getStats.mockResolvedValue({ total: 0, resolvido: 0, underReview: 0, categories: {} });
  service.getAllIssues.mockResolvedValue({ data: [], page: 1, totalPages: 1 });
  service.getIssuesUnderReview.mockResolvedValue([]);
  service.getTopSupportedIssues.mockResolvedValue([]);
  service.clearUnderReview.mockResolvedValue(true);
});

describe("AdminCommunityIssues — diálogos de moderação (onda 343A)", () => {
  it("remoção em voo não fecha/troca de alvo, recusa mantém motivo e ack fecha sem vazar rascunho", async () => {
    const first = deferred<boolean>();
    service.removeIssue.mockReturnValueOnce(first.promise);
    renderPage();

    fireEvent.click(await screen.findByText("remover-a"));
    const reason = await screen.findByPlaceholderText("Motivo da remoção...");
    fireEvent.change(reason, { target: { value: "spam confirmado" } });
    fireEvent.click(screen.getByRole("button", { name: "Remover Issue" }));
    await waitFor(() => expect(service.removeIssue).toHaveBeenCalledWith("issue-a", "spam confirmado"));

    // Em voo: Esc, Cancelar, editar, trocar de alvo e aprovar outro caminho são bloqueados.
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByText("remover-b"));
    fireEvent.click(screen.getByText("aprovar-a"));
    expect(await screen.findByPlaceholderText("Motivo da remoção...")).toBeDisabled();
    expect(screen.getByPlaceholderText("Motivo da remoção...")).toHaveValue("spam confirmado");
    expect(service.clearUnderReview).not.toHaveBeenCalled();

    // Recusa do servidor: diálogo e motivo sobrevivem para corrigir/repetir.
    first.resolve(false);
    await waitFor(() =>
      expect(screen.getByPlaceholderText("Motivo da remoção...")).not.toBeDisabled(),
    );
    expect(screen.getByPlaceholderText("Motivo da remoção...")).toHaveValue("spam confirmado");

    // Ack exato fecha; abrir outro alvo começa com rascunho limpo.
    service.removeIssue.mockResolvedValueOnce(true);
    fireEvent.click(screen.getByRole("button", { name: "Remover Issue" }));
    await waitFor(() =>
      expect(screen.queryByPlaceholderText("Motivo da remoção...")).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByText("remover-b"));
    expect(await screen.findByPlaceholderText("Motivo da remoção...")).toHaveValue("");
  });

  it("fechar sem remover descarta o rascunho; status não vaza entre alvos nem fecha em voo", async () => {
    renderPage();

    fireEvent.click(await screen.findByText("remover-a"));
    fireEvent.change(await screen.findByPlaceholderText("Motivo da remoção..."), {
      target: { value: "motivo do A" },
    });
    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    await waitFor(() =>
      expect(screen.queryByPlaceholderText("Motivo da remoção...")).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByText("remover-b"));
    expect(await screen.findByPlaceholderText("Motivo da remoção...")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    const pending = deferred<boolean>();
    service.updateStatus.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByText("status-a"));
    fireEvent.click(await screen.findByRole("button", { name: "Resolvido" }));
    fireEvent.click(screen.getByRole("button", { name: "Atualizar Status" }));
    await waitFor(() => expect(service.updateStatus).toHaveBeenCalledWith("issue-a", "resolvido"));

    fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
    fireEvent.click(screen.getByText("status-b"));
    expect(screen.getByText("resolvido")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();

    pending.resolve(true);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Atualizar Status" })).not.toBeInTheDocument(),
    );
    // isPending libera logo após o ack; clicar até a trava abrir (como o botão real reabilita).
    await waitFor(() => {
      fireEvent.click(screen.getByText("status-b"));
      expect(screen.getByText("sem-status")).toBeInTheDocument();
    });
  });
});
