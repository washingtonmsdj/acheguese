import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuItem } from "@/core/business/services/MenuService";
import { ItemForm } from "./ItemForm";
import {
  buildItemFormDefaults,
  buildMenuItemPayload,
  itemSchema,
  type ItemFormSubmitValues,
} from "./ItemForm.model";

/**
 * Onda 288A — preço vazio não é grátis.
 *
 * Antes: `ItemFormFields` convertia '' em 0 e item novo nascia com
 * preço 0, então limpar/não preencher salvava o item como gratuito.
 * Agora ausência é `undefined` e o juiz SSOT `parseMenuPrice` no
 * schema bloqueia vazio/inválido; zero explícito continua válido.
 */

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
  }),
}));

const validValues = { name: "Pizza", is_available: true };

describe("itemSchema — preço (onda 288A)", () => {
  it("preço vazio (undefined) bloqueia com erro de obrigatório", () => {
    const result = itemSchema.safeParse({ ...validValues, price: undefined });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/Preço é obrigatório/);
    }
  });

  it("zero explícito é válido (item gratuito)", () => {
    const result = itemSchema.safeParse({ ...validValues, price: 0 });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.price).toBe(0);
  });

  it("preço válido com 2 casas passa normalizado pelo juiz", () => {
    const result = itemSchema.safeParse({ ...validValues, price: 12.5 });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.price).toBe(12.5);
  });

  it.each([-1, 10.999, Number.NaN, Number.POSITIVE_INFINITY])(
    "preço inválido %s bloqueia com erro de inválido",
    (price) => {
      const result = itemSchema.safeParse({ ...validValues, price });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toMatch(/Preço inválido/);
      }
    },
  );
});

describe("buildItemFormDefaults — preço (onda 288A)", () => {
  it("item novo nasce sem preço, nunca grátis por padrão", () => {
    expect(buildItemFormDefaults(null).price).toBeUndefined();
    expect(buildItemFormDefaults(undefined).price).toBeUndefined();
  });

  it("item existente mantém zero explícito e preço válido", () => {
    expect(buildItemFormDefaults({ price: 0 } as MenuItem).price).toBe(0);
    expect(buildItemFormDefaults({ price: 19.9 } as MenuItem).price).toBe(19.9);
  });

  it("preço existente inválido vira campo vazio, não zero", () => {
    expect(buildItemFormDefaults({ price: 10.999 } as MenuItem).price).toBeUndefined();
    expect(buildItemFormDefaults({ price: -5 } as MenuItem).price).toBeUndefined();
  });
});

describe("buildMenuItemPayload — preço (onda 288A)", () => {
  const options = { allowCategorySelection: true, allowImage: true };

  it("preserva zero explícito no payload", () => {
    const payload = buildMenuItemPayload(
      { ...validValues, price: 0 } as ItemFormSubmitValues,
      {},
      options,
    );
    expect(payload.price).toBe(0);
  });

  it("recusa payload sem preço provado em vez de fingir zero", () => {
    expect(() =>
      buildMenuItemPayload(
        { ...validValues, price: undefined } as unknown as ItemFormSubmitValues,
        {},
        options,
      ),
    ).toThrow(/Preço inválido/);
  });
});

describe("ItemForm — preço vazio não salva (onda 288A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  });

  function renderForm(onSubmit = vi.fn().mockResolvedValue(true)) {
    render(
      <ItemForm
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        categories={[]}
        allowCategorySelection={false}
        allowImage={false}
      />,
    );
    return onSubmit;
  }

  it("salvar com preço vazio bloqueia e mostra erro, sem submit", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Pizza");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    expect(await screen.findByText(/Preço é obrigatório/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("limpar o preço digitado volta a bloquear (não vira 0)", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();
    const priceInput = screen.getByLabelText(/Pre[cç]o \(R\$\)/i);

    await user.type(screen.getByLabelText("Nome"), "Pizza");
    await user.type(priceInput, "12.5");
    await user.clear(priceInput);
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    expect(await screen.findByText(/Preço é obrigatório/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("zero digitado explicitamente salva como gratuito", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Amostra grátis");
    await user.type(screen.getByLabelText(/Pre[cç]o \(R\$\)/i), "0");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ price: 0 });
  });

  it("preço com mais de 2 casas bloqueia com erro de inválido", async () => {
    const user = userEvent.setup();
    const onSubmit = renderForm();

    await user.type(screen.getByLabelText("Nome"), "Pizza");
    await user.type(screen.getByLabelText(/Pre[cç]o \(R\$\)/i), "10.999");
    await user.click(screen.getByRole("button", { name: /^Criar$/i }));

    expect(await screen.findByText(/Preço inválido/)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
