import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";

function renderView(onSave = vi.fn(async () => {})) {
  render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={[]}
        photos={[{ value: "foto-bolo.jpg", label: "Bolo" }]}
        onSave={onSave}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
  fireEvent.change(screen.getByLabelText(/Nome/), {
    target: { value: "Bolo de cenoura" },
  });
  fireEvent.change(screen.getByLabelText(/Categoria/), {
    target: { value: "Bolos" },
  });
  fireEvent.change(screen.getByLabelText(/Foto da galeria/), {
    target: { value: "foto-bolo.jpg" },
  });
  return onSave;
}

describe("BusinessCatalogView — trocar tipo não descarta categoria/foto (onda311a)", () => {
  it("produto → serviço → produto preserva categoria e foto digitadas", () => {
    renderView();
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "service" },
    });
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "product" },
    });
    expect(screen.getByLabelText(/Categoria/)).toHaveValue("Bolos");
    expect(screen.getByLabelText(/Foto da galeria/)).toHaveValue(
      "foto-bolo.jpg",
    );
  });

  it("salvar como serviço não envia categoria/foto (serviço não tem essas colunas)", async () => {
    const onSave = renderView();
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "service" },
    });
    const form = screen
      .getByRole("button", { name: "Salvar item" })
      .closest("form");
    await act(async () => {
      form!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "service",
        name: "Bolo de cenoura",
        category: "",
        image: null,
      }),
      undefined,
    );
  });

  it("salvar como produto após ida e volta envia categoria e foto preservadas", async () => {
    const onSave = renderView();
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "service" },
    });
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "product" },
    });
    const form = screen
      .getByRole("button", { name: "Salvar item" })
      .closest("form");
    await act(async () => {
      form!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "product",
        category: "Bolos",
        image: "foto-bolo.jpg",
      }),
      undefined,
    );
  });
});
