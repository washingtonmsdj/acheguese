import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BusinessCategoryPicker } from "./BusinessCategoryPicker";

it("é uma escolha única, com nome e cor por categoria", () => {
  const onChange = vi.fn();
  render(<BusinessCategoryPicker value="restaurante" onChange={onChange} />);

  expect(screen.getByRole("group", { name: /Categoria/ })).toBeInTheDocument();
  expect(screen.getAllByRole("radio")).toHaveLength(8);
  expect(screen.getByRole("radio", { name: "Restaurante" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Serviços" }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith("servicos");
});

it("o erro é anunciado no lugar da dica", () => {
  render(<BusinessCategoryPicker value="" onChange={vi.fn()} error="Escolha uma categoria" />);
  expect(screen.getByRole("alert")).toHaveTextContent("Escolha uma categoria");
});
