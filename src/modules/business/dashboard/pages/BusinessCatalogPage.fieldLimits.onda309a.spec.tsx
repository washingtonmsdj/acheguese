import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { CATALOG_FIELD_LIMITS } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

function renderCatalog(onSave = vi.fn(async () => {})) {
  render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Loja" }}
        items={[]}
        onSave={onSave}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
  return onSave;
}

describe("BusinessCatalogView limites de campo (onda 309A)", () => {
  it("nome acima do limite avisa em vez de cortar em silêncio", async () => {
    const onSave = renderCatalog();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    const name = screen.getByLabelText(/^Nome/);
    fireEvent.change(name, {
      target: { value: "n".repeat(CATALOG_FIELD_LIMITS.name + 1) },
    });
    // Sem maxLength o texto colado não é truncado sem aviso.
    expect(name).toHaveValue("n".repeat(CATALOG_FIELD_LIMITS.name + 1));
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `no máximo ${CATALOG_FIELD_LIMITS.name} caracteres`,
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("nome no limite salva", async () => {
    const onSave = renderCatalog();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    fireEvent.change(screen.getByLabelText(/^Nome/), {
      target: { value: "n".repeat(CATALOG_FIELD_LIMITS.name) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  });
});
