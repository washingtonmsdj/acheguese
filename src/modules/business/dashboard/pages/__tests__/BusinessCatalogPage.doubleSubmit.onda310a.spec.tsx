import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25,
  active: true,
  category: "Bolos",
  image: null,
  createdAt: "2026-01-01",
};

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("BusinessCatalogView — escrita em andamento não duplica (onda310a)", () => {
  it("dois submits no mesmo tick criam um item só", async () => {
    const gate = deferred();
    const onSave = vi.fn(() => gate.promise);
    render(
      <MemoryRouter>
        <BusinessCatalogView
          showIdentity={false}
          business={{ name: "Padaria Central" }}
          items={[]}
          onSave={onSave}
          onRemove={vi.fn(async () => {})}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    fireEvent.change(screen.getByLabelText(/Nome/), {
      target: { value: "Pão de queijo" },
    });
    const form = screen
      .getByRole("button", { name: "Salvar item" })
      .closest("form");
    expect(form).not.toBeNull();

    // Duplo clique/Enter repetido antes do commit do estado `pending`:
    // os dois eventos enxergam o mesmo closure com pending=false.
    act(() => {
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Pão de queijo" }),
      undefined,
    );

    await act(async () => {
      gate.resolve();
    });
  });

  it("após a escrita assentar, salvar de novo volta a ser permitido", async () => {
    const onSave = vi.fn(async () => {});
    render(
      <MemoryRouter>
        <BusinessCatalogView
          showIdentity={false}
          business={{ name: "Padaria Central" }}
          items={[item]}
          onSave={onSave}
          onRemove={vi.fn(async () => {})}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    const form = screen
      .getByRole("button", { name: "Salvar item" })
      .closest("form");
    await act(async () => {
      form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSave).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    const formAgain = screen
      .getByRole("button", { name: "Salvar item" })
      .closest("form");
    await act(async () => {
      formAgain!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(onSave).toHaveBeenCalledTimes(2);
  });
});
