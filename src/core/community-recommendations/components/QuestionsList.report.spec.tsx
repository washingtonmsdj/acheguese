import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/routing/hooks/useCommunityUrls", () => ({
  useCommunityUrls: () => ({ newRecommendation: "/nova-pergunta" }),
}));

import { QuestionsList } from "./QuestionsList";
import type { QuestionItem } from "../hooks/useRecomendacoes";

const question: QuestionItem = {
  id: "q-1",
  titulo: "Onde compro gás no bairro?",
  description: "Preciso de indicação",
  category: "servicos",
  respostas_count: 0,
  resolved: false,
  created_at: new Date().toISOString(),
  autor_id: "autor-1",
  autor: { id: "autor-1", name: "Moradora", avatar_url: "" },
};

describe("QuestionsList — denúncia de pergunta", () => {
  it("clicar em Reportar pergunta chama o handler com o id da pergunta", () => {
    const onReportQuestion = vi.fn();
    render(
      <MemoryRouter>
        <QuestionsList
          questions={[question]}
          loading={false}
          initialLoading={false}
          sentinelRef={{ current: null }}
          onReportQuestion={onReportQuestion}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reportar pergunta" }));

    expect(onReportQuestion).toHaveBeenCalledTimes(1);
    expect(onReportQuestion).toHaveBeenCalledWith("q-1");
  });

  it("lista vazia continua mostrando o estado vazio honesto", () => {
    render(
      <MemoryRouter>
        <QuestionsList
          questions={[]}
          loading={false}
          initialLoading={false}
          sentinelRef={{ current: null }}
          onReportQuestion={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Nenhuma pergunta ainda.")).toBeInTheDocument();
  });
});
