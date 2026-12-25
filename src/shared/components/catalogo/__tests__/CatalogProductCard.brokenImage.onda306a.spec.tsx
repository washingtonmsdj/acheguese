import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CatalogProductCard from "../CatalogProductCard";

const product = {
  id: "p1",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25.5,
  image_url: "/images/quebrada.jpg",
  category: "Doces",
  featured: false,
  promotion: false,
};

describe("CatalogProductCard — foto quebrada (onda306a)", () => {
  it("erro de carregamento troca a foto quebrada pelo placeholder, sem sumir o item", () => {
    const { container } = render(<CatalogProductCard product={product} />);

    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    fireEvent.error(img!);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("Bolo de cenoura")).toBeInTheDocument();
  });

  it("trocar a foto depois do erro volta a mostrar imagem (erro não gruda)", () => {
    const { container, rerender } = render(
      <CatalogProductCard product={product} />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();

    rerender(
      <CatalogProductCard
        product={{ ...product, image_url: "/images/nova.jpg" }}
      />,
    );

    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      "/images/nova.jpg",
    );
  });
});
