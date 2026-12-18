import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/core/business/services/businessCatalogService", () => ({
  CATALOG_PRICE_MAX: 99999999.99,
  CATALOG_FIELD_LIMITS: { name: 120, description: 500, category: 80 },
  businessCatalogService: {
    list: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
  },
}));

vi.mock("@/core/business/services/BusinessGalleryService", () => ({
  businessGalleryService: { list: vi.fn() },
}));

vi.mock("../../businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: vi.fn(),
}));

vi.mock("../../components/BusinessManagementIdentity", () => ({
  BusinessManagementIdentity: ({ business }: { business: { name: string } }) => (
    <div>{business.name}</div>
  ),
}));

import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "../BusinessCatalogPage";

const item: BusinessCatalogItem = {
  id: "item-1",
  kind: "product",
  name: "Açaí 500ml",
  description: "Com granola",
  price: 18,
  active: true,
  category: "Sobremesas",
  image: null,
  createdAt: "2026-01-05",
};

function renderView(items: BusinessCatalogItem[] = [item]) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onRemove = vi.fn().mockResolvedValue(undefined);
  render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Loja Central" }}
      items={items}
      onSave={onSave}
      onRemove={onRemove}
    />,
  );
  return { onSave, onRemove };
}

describe("BusinessCatalogView — controles do gestor (onda 339A)", () => {
  it("Switch 'Disponível' do formulário tem nome acessível e salva o estado desligado", async () => {
    const { onSave } = renderView();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar item" }));

    const toggle = screen.getByRole("switch", { name: "Disponível" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");

    fireEvent.change(screen.getByLabelText(/^Nome/), {
      target: { value: "Suco de laranja" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Suco de laranja", active: false }),
      undefined,
    );
  });

  it("editar item inativo mostra o Switch desligado e religa pelo nome acessível", async () => {
    const { onSave } = renderView([{ ...item, active: false }]);
    fireEvent.click(
      screen.getAllByRole("button", { name: "Editar item: Açaí 500ml" })[0],
    );

    const toggle = screen.getByRole("switch", { name: "Disponível" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ active: true }),
      "item-1",
    );
  });

  it("controles duplicados da lista (rápido, desktop e menu) nomeiam a mesma ação e o item", async () => {
    renderView();

    // Editar existe no atalho (mobile) e no botão desktop: mesmo nome.
    expect(
      screen.getAllByRole("button", { name: "Editar item: Açaí 500ml" }),
    ).toHaveLength(2);
    const remove = screen.getByRole("button", {
      name: "Remover item: Açaí 500ml",
    });
    // Ícones decorativos fora da árvore acessível, como nos demais botões.
    for (const button of [
      ...screen.getAllByRole("button", { name: "Editar item: Açaí 500ml" }),
      remove,
    ]) {
      expect(button.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
    }
    expect(
      screen.getByRole("switch", { name: "Disponibilidade de Açaí 500ml" }),
    ).toHaveAttribute("aria-checked", "true");

    const menuTrigger = screen.getByRole("button", {
      name: "Opções de Açaí 500ml",
    });
    menuTrigger.focus();
    fireEvent.keyDown(menuTrigger, { key: "ArrowDown" });
    expect(
      await screen.findByRole("menuitem", {
        name: "Editar item: Açaí 500ml",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: "Desativar item: Açaí 500ml" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("menuitem", { name: "Remover item: Açaí 500ml" }),
    ).toBeTruthy();
  });
});
