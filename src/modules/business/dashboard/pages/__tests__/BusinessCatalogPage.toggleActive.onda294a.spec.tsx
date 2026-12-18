import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25.5,
  active: true,
  category: "Doces",
  image: null,
  createdAt: "2026-01-01",
};

describe("BusinessCatalogView — ativar/desativar (onda294a)", () => {
  it("switch chama onToggleActive parcial, nunca onSave com o item inteiro", async () => {
    const onSave = vi.fn(async () => {});
    const onToggleActive = vi.fn(async () => {});
    render(
      <MemoryRouter>
        <BusinessCatalogView
          showIdentity={false}
          business={{ name: "Padaria Central" }}
          items={[item]}
          onSave={onSave}
          onToggleActive={onToggleActive}
          onRemove={vi.fn(async () => {})}
        />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole("switch", { name: "Disponibilidade de Bolo de cenoura" }),
    );

    await waitFor(() =>
      expect(onToggleActive).toHaveBeenCalledWith(item, false),
    );
    // onSave reescreveria nome/preço/categoria/imagem do snapshot da
    // lista, revertendo edição concorrente sem avisar.
    expect(onSave).not.toHaveBeenCalled();
  });
});
