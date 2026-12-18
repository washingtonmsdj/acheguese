import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CategoryForm } from "../components/menu/CategoryForm";
import { ItemForm } from "../components/menu/ItemForm";
import type { MenuCategory, MenuItem } from "@/core/business/services/MenuService";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" }, activeProfile: { id: "p1" } }),
}));

const category = (over: Partial<MenuCategory>): MenuCategory => ({
  id: "cat-1",
  menu_id: "menu-1",
  name: "Entradas",
  description: "Para começar",
  display_order: 0,
  is_active: true,
  created_at: "",
  updated_at: "",
  ...over,
});

const item = (over: Partial<MenuItem>): MenuItem => ({
  id: "item-1",
  menu_id: "menu-1",
  category_id: "cat-1",
  name: "Moqueca",
  description: null,
  price: 49.9,
  image_url: null,
  image_reference: null,
  display_order: 0,
  is_available: true,
  is_featured: false,
  preparation_time_min: null,
  stock_quantity: 7,
  stock_alert_threshold: null,
  tags: null,
  allergens: null,
  nutritional_info: null,
  created_at: "",
  updated_at: "",
  ...over,
});

describe("Onda 284A — gestor de cardápio: formulários e erro≠vazio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);
  });

  it("CategoryForm montado sempre: abrir edição de outra categoria mostra os valores dela", async () => {
    const props = { onClose: vi.fn(), onSubmit: vi.fn().mockResolvedValue(true) };
    const { rerender } = render(<CategoryForm open={false} category={null} {...props} />);
    rerender(<CategoryForm open category={category({})} {...props} />);
    expect(await screen.findByDisplayValue("Entradas")).toBeTruthy();

    rerender(
      <CategoryForm
        open
        category={category({ id: "cat-2", name: "Sobremesas", description: "Doces", is_active: false })}
        {...props}
      />,
    );
    expect(await screen.findByDisplayValue("Sobremesas")).toBeTruthy();
    expect(screen.getByDisplayValue("Doces")).toBeTruthy();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("CategoryForm envia is_active e mantém aberto/digitado quando submit retorna false", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(false);
    render(
      <CategoryForm
        open
        category={category({ is_active: false })}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    await user.click(await screen.findByRole("button", { name: /^Atualizar$/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ name: "Entradas", is_active: false });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("Entradas")).toBeTruthy();
  });

  it("ItemForm montado sempre: abrir edição mostra nome/preço/estoque do item, não vazio/anterior", async () => {
    const props = {
      onClose: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue(true),
      categories: [],
      allowCategorySelection: false,
      allowImage: false,
    };
    const { rerender } = render(<ItemForm open={false} item={null} {...props} />);
    rerender(<ItemForm open item={item({})} {...props} />);
    expect(await screen.findByDisplayValue("Moqueca")).toBeTruthy();

    rerender(<ItemForm open item={item({ id: "item-2", name: "Acarajé", price: 15 })} {...props} />);
    expect(await screen.findByDisplayValue("Acarajé")).toBeTruthy();
    expect(screen.queryByDisplayValue("Moqueca")).toBeNull();
  });

  it("página trata erro de itens/categorias/menu como erro, nunca como vazio", () => {
    const page = readFileSync(
      "src/modules/business/gastronomy/pages/MenuManagementPage.tsx",
      "utf8",
    );
    expect(page).toContain("itemsError || totalItemsError");
    expect(page).toContain("Não foi possível carregar os itens do cardápio.");
    expect(page).toContain("categoriesError");
    expect(page).toContain("Não foi possível carregar as categorias do cardápio.");
    expect(page).toContain("menuIdError");
    // is_active da categoria não é mais descartado no submit
    expect(page).toContain("await updateCategoryAsync({ categoryId: selectedCategory.id, ...values })");
    expect(page).toContain("await createCategoryAsync(values)");

    const service = readFileSync("src/core/business/services/MenuService.ts", "utf8");
    expect(service).toContain("is_available: input.is_active ?? true");
  });
});
