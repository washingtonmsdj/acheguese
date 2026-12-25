import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "./BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "item-1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Fatia generosa",
  price: 12,
  active: true,
  category: "Doces",
  image: null,
  createdAt: "2026-12-01T10:00:00.000Z",
};

function view(items: BusinessCatalogItem[], onSave = vi.fn(async () => {}), onRemove = vi.fn(async () => {})) {
  return (
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Padaria Teste" }}
      items={items}
      onSave={onSave}
      onRemove={onRemove}
    />
  );
}

describe("BusinessCatalogView — diálogo sobre snapshot velho (onda 345A)", () => {
  it("item alterado fora do diálogo bloqueia salvar por cima e oferece recarregar", () => {
    const onSave = vi.fn(async () => {});
    const { rerender } = render(view([item], onSave));

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    expect(screen.getByDisplayValue("Bolo de cenoura")).toBeInTheDocument();

    // Outra sessão renomeia e reprecia o item; a lista (prop) já reflete.
    const updated = { ...item, name: "Bolo de cenoura com chocolate", price: 15 };
    rerender(view([updated], onSave));

    expect(screen.getByRole("alert")).toHaveTextContent(/alterado fora desta tela/i);
    const save = screen.getByRole("button", { name: "Salvar item" });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /recarregar item/i }));
    expect(screen.getByDisplayValue("Bolo de cenoura com chocolate")).toBeInTheDocument();
    expect(screen.getByDisplayValue("15,00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar item" })).toBeEnabled();
  });

  it("item removido fora do diálogo de edição não salva fantasma", () => {
    const onSave = vi.fn(async () => {});
    const { rerender } = render(view([item], onSave));

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    rerender(view([], onSave));

    expect(screen.getByRole("alert")).toHaveTextContent(/não está mais no catálogo/i);
    expect(screen.getByRole("button", { name: "Salvar item" })).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("item removido fora do diálogo de remoção não confirma remoção fantasma", () => {
    const onRemove = vi.fn(async () => {});
    const { rerender } = render(view([item], vi.fn(async () => {}), onRemove));

    fireEvent.click(screen.getAllByRole("button", { name: "Remover item: Bolo de cenoura" })[0]);
    expect(screen.getByText(/será removido do catálogo/i)).toBeInTheDocument();

    rerender(view([], vi.fn(async () => {}), onRemove));

    expect(screen.getByText(/não está mais no catálogo/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Remover item" });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("sem mudança externa, editar e salvar segue normal", async () => {
    const onSave = vi.fn(async () => {});
    render(view([item], onSave));

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    fireEvent.change(screen.getByDisplayValue("Bolo de cenoura"), {
      target: { value: "Bolo de laranja" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: "Bolo de laranja" });
    expect(onSave.mock.calls[0][1]).toBe("item-1");
  });
});
