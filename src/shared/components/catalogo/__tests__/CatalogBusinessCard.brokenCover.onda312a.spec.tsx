import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import CatalogBusinessCard from "../CatalogBusinessCard";

const biz = {
  name: "Casa Verde",
  category: "Mercado",
  logo: null,
  capa: "https://example.com/capa-morta.jpg",
  neighborhood: "Pituba",
  description: "Produtos do bairro",
};

describe("CatalogBusinessCard — capa quebrada (onda 312A)", () => {
  it("capa que falha ao carregar vira o cabeçalho sem capa, sem imagem quebrada", () => {
    render(<CatalogBusinessCard biz={biz} />);
    const cover = screen.getByAltText("Capa de Casa Verde");
    fireEvent.error(cover);

    expect(screen.queryByAltText("Capa de Casa Verde")).toBeNull();
    // O restante do card continua íntegro.
    expect(screen.getByText("Casa Verde")).toBeTruthy();
    expect(screen.getByRole("button", { name: /copiar link/i })).toBeTruthy();
  });

  it("trocar a capa depois do erro volta a mostrar imagem", () => {
    const { rerender } = render(<CatalogBusinessCard biz={biz} />);
    fireEvent.error(screen.getByAltText("Capa de Casa Verde"));
    expect(screen.queryByAltText("Capa de Casa Verde")).toBeNull();

    rerender(
      <CatalogBusinessCard
        biz={{ ...biz, capa: "https://example.com/capa-nova.jpg" }}
      />,
    );
    expect(screen.getByAltText("Capa de Casa Verde")).toBeTruthy();
  });

  it("sem capa continua sem imagem (estado assentado intacto)", () => {
    render(<CatalogBusinessCard biz={{ ...biz, capa: null }} />);
    expect(screen.queryByAltText("Capa de Casa Verde")).toBeNull();
    expect(screen.getByText("Casa Verde")).toBeTruthy();
  });
});
