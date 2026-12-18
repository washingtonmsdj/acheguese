import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CategoryForm } from "../components/menu/CategoryForm";

/**
 * Onda 22 (Gastronomia B) — varredura I-E5 nas demais superfícies:
 * CategoryForm limpava (form.reset) antes do resultado, a exclusão de
 * foto (BusinessPhotosPage) fechava o AlertDialog antes do resultado e
 * a exclusão de avaliação não tinha confirmação nem aguardava. Correção
 * pelo SSOT existente: contrato boolean do ItemForm (reset só no
 * sucesso), preventDefault+mutateAsync do BusinessCatalogPage/
 * OrderOperationsPanel e ConfirmActionDialog assíncrono da onda 20.
 */
describe("CategoryForm — só limpa após sucesso (contrato ItemForm)", () => {
  it("falha (onSubmit=false) preserva os valores digitados", async () => {
    const onSubmit = vi.fn().mockResolvedValue(false);
    render(<CategoryForm open onClose={() => {}} onSubmit={onSubmit} category={null} />);
    const name = screen.getByPlaceholderText(/Entradas/);
    fireEvent.change(name, { target: { value: "Sobremesas" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(name).toHaveProperty("value", "Sobremesas");
  });

  it("sucesso (onSubmit=true) limpa o formulário", async () => {
    const onSubmit = vi.fn().mockResolvedValue(true);
    render(<CategoryForm open onClose={() => {}} onSubmit={onSubmit} category={null} />);
    const name = screen.getByPlaceholderText(/Entradas/);
    fireEvent.change(name, { target: { value: "Sobremesas" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(name).toHaveProperty("value", ""));
  });

  it("abrir para editar mostra os dados da categoria (sem estado velho)", () => {
    const category = {
      id: "cat-1",
      name: "Entradas",
      description: "Para começar",
      is_active: true,
    } as never;
    const { rerender } = render(
      <CategoryForm open={false} onClose={() => {}} onSubmit={vi.fn()} category={null} />,
    );
    rerender(
      <CategoryForm open onClose={() => {}} onSubmit={vi.fn()} category={category} />,
    );
    expect(screen.getByPlaceholderText(/Entradas/)).toHaveProperty("value", "Entradas");
  });
});

describe("demais superfícies — contrato aguardado (fonte)", () => {
  const repoRoot = resolve(fileURLToPath(import.meta.url), "../../../../../..");
  const read = (p: string) => readFileSync(resolve(repoRoot, p), "utf8");

  it("BusinessPhotosPage: exclusão aguarda e só fecha no sucesso", () => {
    const page = read("src/modules/business/dashboard/pages/BusinessPhotosPage.tsx");
    expect(page).toContain("event.preventDefault()");
    expect(page).toContain("await gallery.remove.mutateAsync(removingPhoto.id)");
    expect(page).not.toContain("gallery.remove.mutate(removingPhoto.id)");
  });

  it("ReviewsSection: exclusão com confirmação assíncrona aguardada", () => {
    const section = read(
      "src/modules/business/gastronomy/components/ReviewsSection.tsx",
    );
    expect(section).toContain("ConfirmActionDialog");
    expect(section).toContain("await deleteReview(reviewToDelete)");
    expect(section).not.toContain("onDelete={() => deleteReview(review.id)}");
  });

  it("MenuManagementPage: submit de categoria devolve sucesso/falha ao form", () => {
    const page = read("src/modules/business/gastronomy/pages/MenuManagementPage.tsx");
    expect(page).toContain("return false; // mantem formulario aberto");
    expect(page).toContain("return true;");
  });
});
