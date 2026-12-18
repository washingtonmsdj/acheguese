import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemForm } from "../components/menu/ItemForm";

/**
 * Onda 23 (Gastronomia B) — ItemForm sempre montado (open controlado pelo
 * pai, como o CategoryForm da onda 22): defaultValues só valem na montagem,
 * então abrir para editar mostrava vazio/estado da abertura anterior e
 * salvar gravava por cima do item com valores velhos. Correção pelo SSOT
 * existente: ao abrir, form.reset(buildItemFormDefaults(item)) — mesma
 * porta que monta os defaults — e o ajuste de imagem volta ao padrão.
 */
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

const itemA = {
  id: "item-a",
  name: "Pizza Margherita",
  description: "Molho e manjericão",
  price: 45.9,
  category_id: "",
  is_available: true,
  is_featured: false,
  tags: [],
  allergens: [],
  nutritional_info: {},
} as never;

const itemB = {
  id: "item-b",
  name: "Suco de laranja",
  description: "",
  price: 12,
  category_id: "",
  is_available: true,
  is_featured: false,
  tags: [],
  allergens: [],
  nutritional_info: {},
} as never;

function renderForm(props: Partial<Parameters<typeof ItemForm>[0]> = {}) {
  const all = {
    open: false,
    onClose: vi.fn(),
    onSubmit: vi.fn().mockResolvedValue(true),
    item: null,
    categories: [],
    allowCategorySelection: false,
    allowImage: false,
    ...props,
  };
  const utils = render(<ItemForm {...all} />);
  const rerenderForm = (next: Partial<Parameters<typeof ItemForm>[0]>) =>
    utils.rerender(<ItemForm {...all} {...next} />);
  return { ...utils, rerenderForm, onSubmit: all.onSubmit };
}

describe("ItemForm — sincroniza ao abrir (SSOT CategoryForm onda 22)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  });

  it("abrir para editar mostra os dados do item (sem estado velho)", () => {
    const { rerenderForm } = renderForm();
    rerenderForm({ open: true, item: itemA });
    expect(screen.getByLabelText("Nome")).toHaveProperty("value", "Pizza Margherita");
    expect(screen.getByLabelText("Descrição")).toHaveProperty(
      "value",
      "Molho e manjericão",
    );
    expect(screen.getByLabelText(/Preço \(R\$\)/)).toHaveProperty("value", "45.9");
  });

  it("trocar de item e voltar para criar não reaproveita valores anteriores", () => {
    const { rerenderForm } = renderForm({ open: true, item: itemA });
    rerenderForm({ open: false, item: null });
    rerenderForm({ open: true, item: itemB });
    expect(screen.getByLabelText("Nome")).toHaveProperty("value", "Suco de laranja");

    rerenderForm({ open: false, item: null });
    rerenderForm({ open: true, item: null });
    expect(screen.getByLabelText("Nome")).toHaveProperty("value", "");
    // preço não informado != zero (Fase 2 PR15): criar abre vazio
    expect(screen.getByLabelText(/Preço \(R\$\)/)).toHaveProperty("value", "");
  });

  it("salvar após abrir para editar envia os valores do item, não os velhos", async () => {
    const { rerenderForm, onSubmit } = renderForm();
    rerenderForm({ open: true, item: itemA });
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: "Pizza Margherita",
      price: 45.9,
    });
  });

  it("rerender com o mesmo item aberto não atropela a edição em curso", () => {
    const { rerenderForm } = renderForm({ open: true, item: itemA });
    const name = screen.getByLabelText("Nome");
    fireEvent.change(name, { target: { value: "Pizza da casa" } });
    rerenderForm({
      open: true,
      item: { ...(itemA as object), name: "Nome vindo de refetch" } as never,
    });
    expect(name).toHaveProperty("value", "Pizza da casa");
  });

  it("ajuste de imagem (foco) volta ao padrão na próxima abertura", () => {
    const { rerenderForm } = renderForm({ open: true, item: itemA, allowImage: true });
    fireEvent.change(screen.getByLabelText(/Foco horizontal/), {
      target: { value: "10" },
    });
    expect(screen.getByLabelText(/Foco horizontal \(10%\)/)).toBeTruthy();

    rerenderForm({ open: false, item: null, allowImage: true });
    rerenderForm({ open: true, item: null, allowImage: true });
    expect(screen.getByLabelText(/Foco horizontal \(50%\)/)).toBeTruthy();
  });
});
