import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  useTerritoryOptions: vi.fn(),
}));

vi.mock("@/core/territorial/highlights/useTerritoryOptions", () => ({
  useTerritoryOptions: mocks.useTerritoryOptions,
}));
vi.mock("@/core/territorial/highlights/useHighlightsAdmin", () => ({
  useHighlightsAdmin: () => ({
    highlights: [],
    isLoading: false,
    create: { mutate: vi.fn(), isPending: false, error: null },
    update: { mutate: vi.fn(), isPending: false, error: null },
    setStatus: { mutate: vi.fn() },
    remove: { mutate: vi.fn() },
    reorder: { mutate: vi.fn() },
  }),
}));
vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({ confirm: vi.fn(), ConfirmDialog: () => null }),
}));
vi.mock("@/modules/admin/pages/HighlightForm", () => ({
  HighlightForm: () => null,
}));

import AdminHighlights from "./AdminHighlights";

beforeEach(() => vi.clearAllMocks());

describe("AdminHighlights territórios erro≠vazio (onda340b)", () => {
  it("falha ao carregar territórios é alerta com retry, não 'nenhum disponível'", () => {
    const refetch = vi.fn();
    mocks.useTerritoryOptions.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("rede"),
      refetch,
    });
    render(<AdminHighlights />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /Falha ao carregar territórios/i,
    );
    expect(screen.queryByText(/Nenhum território disponível/i)).toBeNull();
    expect(screen.queryByText(/Nenhum destaque para este território/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /novo destaque/i })).toBeDisabled();
  });

  it("vazio provado mantém a mensagem e não oferece criar sem território", () => {
    mocks.useTerritoryOptions.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    render(<AdminHighlights />);
    expect(screen.getByText(/Nenhum território disponível/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /novo destaque/i })).toBeDisabled();
  });
});
