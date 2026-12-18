import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminTerritoryContent, {
  parsePtBrNumber,
} from "./AdminTerritoryContent";

const mocks = vi.hoisted(() => ({
  bySlug: {} as Record<string, Record<string, unknown>>,
  refetch: vi.fn(),
  generate: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/core/territorial/hooks/useTerritoryAIContentAdmin", () => ({
  useTerritoryAIContentAdmin: (slug: string | null) => ({
    content: undefined,
    isLoading: false,
    isSuccess: false,
    isError: false,
    error: null,
    isFetching: false,
    refetch: mocks.refetch,
    generateWithAI: { mutateAsync: mocks.generate, isPending: false },
    updateContent: { mutateAsync: mocks.update, isPending: false },
    ...(slug ? (mocks.bySlug[slug] ?? {}) : {}),
  }),
}));

vi.mock("@/core/territorial", () => ({
  territorialGroupService: {
    listAllGroups: vi.fn(async () => [
      { id: "1", name: "Alfa", slug: "alfa", members: [{ name: "Bairro A" }] },
      { id: "2", name: "Beta", slug: "beta", members: [] },
    ]),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

function contentFor(slug: string, description: string) {
  return {
    id: `id-${slug}`,
    territory_slug: slug,
    territory_name: slug,
    description,
    history: "",
    demographics: { estimated_population: 45000, area_km2: 2.5 },
    events: [],
    ai_generated_at: null,
    manually_edited_at: null,
    is_manual_override: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function element() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return (
    <QueryClientProvider client={client}>
      <AdminTerritoryContent />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.bySlug = {
    alfa: { content: contentFor("alfa", "Descrição Alfa"), isSuccess: true },
    beta: { content: contentFor("beta", "Descrição Beta"), isSuccess: true },
  };
  mocks.generate.mockResolvedValue({});
  mocks.update.mockResolvedValue({});
});

describe("parsePtBrNumber", () => {
  it.each([
    ["1,5", 1.5],
    ["10.000", 10000],
    ["1.234.567,89", 1234567.89],
    ["45000", 45000],
    ["2.5", 2.5],
    [" 45.000 ", 45000],
  ])("parseia %s -> %s", (raw, expected) => {
    expect(parsePtBrNumber(raw)).toEqual({ ok: true, value: expected });
  });

  it("vazio é ausência legítima", () => {
    expect(parsePtBrNumber("  ")).toEqual({ ok: true, value: undefined });
  });

  it.each(["abc", "1,2,3", "-5", "1.23.4", "10,000.00", "5,", "1..000"])(
    "rejeita %s sem descartar silenciosamente",
    (raw) => {
      expect(parsePtBrNumber(raw)).toEqual({ ok: false });
    },
  );
});

describe("AdminTerritoryContent", () => {
  it("erro de leitura: banner honesto + retry, bloqueia Salvar/Regenerar e não zera campos", async () => {
    const { rerender } = render(element());
    const description = await screen.findByDisplayValue("Descrição Alfa");
    fireEvent.change(description, { target: { value: "Edição em andamento" } });

    mocks.bySlug.alfa = {
      content: contentFor("alfa", "Descrição Alfa"),
      isSuccess: false,
      isError: true,
      error: new Error("broker indisponível"),
    };
    rerender(element());

    expect(
      await screen.findByText(/Não foi possível ler o conteúdo/),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("Edição em andamento")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar/ })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Regenerar com IA/ }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });

  it("null provado = inexistente: campos vazios e Salvar liberado", async () => {
    mocks.bySlug.alfa = { content: null, isSuccess: true };
    render(element());
    await screen.findByText("Conteúdo do Território");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Salvar/ })).toBeEnabled(),
    );
    expect(screen.getByPlaceholderText("Descrição do território...")).toHaveValue("");
  });

  it("undefined = não lido: Salvar/Regenerar bloqueados", async () => {
    mocks.bySlug.alfa = {
      content: undefined,
      isSuccess: false,
      isFetching: true,
    };
    render(element());
    expect(await screen.findByText(/Lendo o conteúdo/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar/ })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Regenerar com IA/ }),
    ).toBeDisabled();
  });

  it("Regenerar exige confirmação", async () => {
    render(element());
    await screen.findByDisplayValue("Descrição Alfa");

    fireEvent.click(screen.getByRole("button", { name: /Regenerar com IA/ }));
    expect(
      await screen.findByText("Regenerar conteúdo com IA?"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(mocks.generate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Regenerar com IA/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Regenerar" }));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalledTimes(1));
  });

  it("dirty-guard: trocar de território com edição não salva pede confirmação", async () => {
    render(element());
    const description = await screen.findByDisplayValue("Descrição Alfa");
    fireEvent.change(description, { target: { value: "Não salvo" } });

    const select = screen.getByDisplayValue("Alfa");
    fireEvent.change(select, { target: { value: "beta" } });
    expect(
      await screen.findByText("Descartar alterações não salvas?"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Continuar editando" }),
    );
    expect(screen.getByDisplayValue("Não salvo")).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("Alfa"), {
      target: { value: "beta" },
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Descartar e trocar" }),
    );
    expect(await screen.findByDisplayValue("Descrição Beta")).toBeInTheDocument();
  });

  it("salva números pt-BR e rejeita inválido sem salvar", async () => {
    render(element());
    await screen.findByDisplayValue("Descrição Alfa");

    fireEvent.change(screen.getByPlaceholderText("ex: 45.000"), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    expect(await screen.findByText(/População inválida/)).toBeInTheDocument();
    expect(mocks.update).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("ex: 45.000"), {
      target: { value: "10.000" },
    });
    fireEvent.change(screen.getByPlaceholderText("ex: 2,5"), {
      target: { value: "1,5" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    expect(mocks.update.mock.calls[0][0].demographics).toMatchObject({
      estimated_population: 10000,
      area_km2: 1.5,
    });
  });
});
