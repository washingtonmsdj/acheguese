import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CatalogBusinessCard from "./CatalogBusinessCard";

const biz = (category: string) => ({
  name: "Clínica Vida",
  category,
  logo: null,
  capa: null,
  neighborhood: "Centro",
  description: null,
});

describe("CatalogBusinessCard — categoria pública (onda340a)", () => {
  it("id gravado vira rótulo canônico com acento, não id cru", () => {
    render(<CatalogBusinessCard biz={biz("saude")} />);
    expect(screen.getByText(/Saúde • Centro/)).toBeTruthy();
    expect(screen.queryByText(/^saude/)).toBeNull();
  });

  it("categoria desconhecida não vaza crua: cai para Outros", () => {
    render(<CatalogBusinessCard biz={biz("xyz-interno")} />);
    expect(screen.getByText(/Outros • Centro/)).toBeTruthy();
    expect(screen.queryByText(/xyz-interno/)).toBeNull();
  });

  it("ausência não inventa categoria nem deixa linha vazia", () => {
    render(<CatalogBusinessCard biz={biz("  ")} />);
    expect(screen.getByText(/Categoria não informada • Centro/)).toBeTruthy();
  });
});
