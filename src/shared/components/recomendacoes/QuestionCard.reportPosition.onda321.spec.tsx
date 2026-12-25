import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 321B — Comunidade-2 (Q&A): o botão "Reportar pergunta" é
// `absolute top-4 right-4`, mas a raiz do card não era `relative`.
// Na lista (QuestionsList, sem ancestral posicionado por card) todos os
// botões empilhavam no mesmo ponto da página — só o último era clicável
// e denunciava a pergunta errada; no detalhe, o botão cobria o badge de
// categoria (ml-auto, mesmo canto).

import { QuestionCard } from "./QuestionCard";

const question = {
  id: "q-1",
  category: "outros",
  titulo: "Quem indica um encanador?",
  description: null,
  created_at: new Date().toISOString(),
  resolved: false,
  autor: { name: "Moradora", avatar_url: null },
};

describe("QuestionCard — posição do botão de denúncia (onda 321B)", () => {
  it("raiz do card é o ancestral posicionado do botão absolute", () => {
    const { container } = render(
      <QuestionCard question={question} onReport={vi.fn()} />,
    );
    const root = container.firstElementChild;
    expect(root?.className).toContain("relative");
    const button = screen.getByRole("button", { name: "Reportar pergunta" });
    expect(button.className).toContain("absolute");
    expect(root?.contains(button)).toBe(true);
  });

  it("cabeçalho reserva espaço para o botão não cobrir o badge", () => {
    const { container } = render(
      <QuestionCard question={question} onReport={vi.fn()} />,
    );
    const header = container.querySelector(".relative > div");
    expect(header?.className).toMatch(/\bpr-\d/);
    expect(screen.getByText("Outros")).toBeTruthy();
  });

  it("clique continua chamando onReport do próprio card", () => {
    const onReport = vi.fn();
    render(<QuestionCard question={question} onReport={onReport} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Reportar pergunta" }),
    );
    expect(onReport).toHaveBeenCalledTimes(1);
  });
});
