import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QueueList } from "./CommunityContentModerationQueue";

const item = {
  id: "post-1",
  authorName: "Moradora",
  content: "Conteudo denunciado ja carregado",
  createdAt: "2026-12-18T10:00:00.000Z",
  priority: 1,
  reportsCount: 2,
  reports: [{ reason: "spam" }],
};

function renderQueue(overrides: Partial<Parameters<typeof QueueList>[0]> = {}) {
  const props = {
    targetType: "post" as const,
    items: [item],
    loading: false,
    error: false,
    hasMore: true,
    loadingMore: false,
    onLoadMore: vi.fn(),
    onRetry: vi.fn(),
    onReview: vi.fn(),
    ...overrides,
  };
  render(<QueueList {...props} />);
  return props;
}

describe("fila de moderacao: erro nao apaga itens carregados (onda345)", () => {
  it("erro de paginacao/refetch mantem a fila e oferece retry", () => {
    const props = renderQueue({ error: true });

    expect(screen.getByText(item.content)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/ultimos|carregad/i);
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it("erro sem itens nao afirma fila vazia e oferece retry", () => {
    const props = renderQueue({ items: [], error: true, hasMore: false });

    expect(
      screen.queryByText(/nenhuma denuncia pendente/i),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it("vazio legitimo sem erro continua afirmando fila vazia", () => {
    renderQueue({ items: [], error: false, hasMore: false });

    expect(screen.getByText(/nenhuma denuncia pendente/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
