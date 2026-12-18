import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/routing/hooks/useCommunityUrls", () => ({
  useCommunityUrls: () => ({ newRecommendation: "/nova-pergunta" }),
}));

import { QuestionsList } from "./QuestionsList";

function renderEmpty(hasActiveFilter: boolean, onClearFilters = vi.fn()) {
  render(
    <MemoryRouter>
      <QuestionsList
        questions={[]}
        loading={false}
        initialLoading={false}
        sentinelRef={{ current: null }}
        hasActiveFilter={hasActiveFilter}
        onClearFilters={onClearFilters}
      />
    </MemoryRouter>,
  );
  return onClearFilters;
}

describe("QuestionsList — vazio sob busca/categoria (onda 313B)", () => {
  it("com filtro ativo, não afirma que não há pergunta nenhuma nem convida à primeira", () => {
    renderEmpty(true);

    expect(
      screen.getByText("Nenhuma pergunta encontrada para essa busca ou categoria."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma pergunta ainda.")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Fazer a primeira pergunta" }),
    ).toBeNull();
  });

  it("com filtro ativo, limpar busca e filtros chama o handler da página", () => {
    const onClearFilters = renderEmpty(true);

    fireEvent.click(
      screen.getByRole("button", { name: "Limpar busca e filtros" }),
    );

    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });

  it("sem filtro, vazio legítimo continua convidando à primeira pergunta", () => {
    renderEmpty(false);

    expect(screen.getByText("Nenhuma pergunta ainda.")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Fazer a primeira pergunta" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Limpar busca e filtros" }),
    ).toBeNull();
  });
});
