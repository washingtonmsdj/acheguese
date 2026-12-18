import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemForm } from "./ItemForm";

/**
 * Onda 27 (Pausados) — preço vazio/não informado não vira R$ 0.
 * Item novo nascia com price=0 pré-preenchido e apagar o campo gravava
 * 0 (onChange '' -> 0; schema min(0) aprovava): item do cardápio
 * criado/editado sem preço ia para a vitrine grátis, sem aviso.
 * Zero explícito continua permitido (cortesia/promoção).
 */

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));

const itemExistente = {
  id: "item-1",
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

function renderForm(item?: never) {
  const onSubmit = vi.fn().mockResolvedValue(true);
  render(
    <ItemForm
      open
      onClose={vi.fn()}
      onSubmit={onSubmit}
      item={item ?? null}
      categories={[]}
      allowCategorySelection={false}
      allowImage={false}
    />,
  );
  return onSubmit;
}

describe("ItemForm — preço não informado não vira R$ 0 (onda 27)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  });

  it("item novo sem informar preço não submete e mostra o erro", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Suco de laranja");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    expect(await screen.findByText(/Preço é obrigatório/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("editar apagando o preço não grava R$ 0", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm(itemExistente);

    await user.clear(screen.getByLabelText(/Preço \(R\$\)/i));
    await user.click(screen.getByRole("button", { name: /^Atualizar$/i }));

    expect(await screen.findByText(/Preço é obrigatório/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("zero explícito continua permitido", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Água da casa");
    await user.type(screen.getByLabelText(/Preço \(R\$\)/i), "0");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ price: 0 });
  });

  it("preço informado submete com o valor digitado", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Suco de laranja");
    await user.type(screen.getByLabelText(/Preço \(R\$\)/i), "12.5");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ price: 12.5 });
  });
});
