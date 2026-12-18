import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CatalogProductCard from "../CatalogProductCard";

// O gestor aceita nome de até 120 e descrição de até 500 caracteres
// (limites do formulário/service). O card público não pode cortar esse
// texto em silêncio: não há detalhe/expandir para o visitante recuperar
// o restante.
const longName =
  "Kit festa completo com bolo, docinhos, salgados e refrigerante para cinquenta pessoas";
const longDescription =
  "Inclui bolo de dois andares com recheio à escolha, trezentos docinhos variados, " +
  "quinhentos salgados fritos e assados, dez litros de refrigerante, descartáveis, " +
  "toalhas de mesa e entrega no bairro em até duas horas antes do evento, com montagem " +
  "da mesa principal e recolhimento das bandejas no dia seguinte sem custo adicional.";
const longCategory = "Festas e eventos completos sob encomenda";

function product(overrides: Partial<Parameters<typeof CatalogProductCard>[0]["product"]> = {}) {
  return {
    id: "p1",
    name: longName,
    description: longDescription,
    price: 899.9,
    image_url: null,
    category: longCategory,
    featured: false,
    promotion: false,
    ...overrides,
  };
}

describe("CatalogProductCard — texto integral (onda315a)", () => {
  it("nome, categoria e descrição longos aparecem inteiros, sem corte visual", () => {
    render(<CatalogProductCard product={product()} />);

    for (const text of [longName, longCategory, longDescription]) {
      const element = screen.getByText(text);
      expect(element.className).not.toMatch(/\btruncate\b/);
      expect(element.className).not.toMatch(/\bline-clamp-\d+\b/);
    }
  });

  it("item curto continua mostrando categoria, descrição e preço", () => {
    render(
      <CatalogProductCard
        product={product({
          name: "Bolo de cenoura",
          description: "Com cobertura de chocolate",
          category: "Doces",
          price: 25.5,
        })}
      />,
    );

    expect(screen.getByText("Bolo de cenoura")).toBeTruthy();
    expect(screen.getByText("Doces")).toBeTruthy();
    expect(screen.getByText("Com cobertura de chocolate")).toBeTruthy();
    expect(screen.getByText(/25,50/)).toBeTruthy();
  });
});
