import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminPagination } from "./AdminPagination";

describe("AdminPagination (onda321a admin-painel)", () => {
  it("clampa página além do total: faixa possível e Próxima desabilitada", () => {
    const onPageChange = vi.fn();
    render(
      <AdminPagination
        currentPage={5}
        totalPages={2}
        totalItems={25}
        itemsPerPage={20}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Mostrando 21 a 25 de 25 resultados")).toBeTruthy();
    expect(screen.getByText("Página 2 de 2")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Próxima/ }) as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it("não renderiza paginação inventada para totalPages inválido ou zero itens", () => {
    const { container, rerender } = render(
      <AdminPagination
        currentPage={1}
        totalPages={Number.NaN}
        totalItems={25}
        itemsPerPage={20}
        onPageChange={vi.fn()}
      />,
    );
    expect(container.textContent).toBe("");

    rerender(
      <AdminPagination
        currentPage={1}
        totalPages={3}
        totalItems={0}
        itemsPerPage={20}
        onPageChange={vi.fn()}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("página válida segue igual e Próxima avança uma página", () => {
    const onPageChange = vi.fn();
    render(
      <AdminPagination
        currentPage={1}
        totalPages={3}
        totalItems={55}
        itemsPerPage={20}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByText("Mostrando 1 a 20 de 55 resultados")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
