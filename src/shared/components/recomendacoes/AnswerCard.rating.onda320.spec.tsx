import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 320B — Comunidade-2 (Q&A): profissional mencionado sem avaliação
// (rating null/undefined/NaN) era exibido com nota inventada "0.0"
// (Number(null) === 0), punindo quem nunca foi avaliado.

import { AnswerCard, type Answer } from "./AnswerCard";

function answerWithRating(rating: number | null | undefined): Answer {
  return {
    id: "answer-1",
    texto: "Recomendo este profissional.",
    created_at: new Date().toISOString(),
    curtidas: 0,
    autor: { name: "Moradora" },
    professional: {
      id: "pro-1",
      name: "Eletricista do bairro",
      service: "Elétrica",
      rating,
    },
  };
}

const handlers = {
  isAuthor: false,
  onToggleLike: vi.fn(),
  onMarkBest: vi.fn(),
  onReport: vi.fn(),
  onNavigateToProfessional: vi.fn(),
  onNavigateToBusiness: vi.fn(),
};

describe("AnswerCard — nota do profissional mencionado (onda 320B)", () => {
  it.each([
    ["null", null],
    ["undefined", undefined],
    ["NaN", Number.NaN],
    ["zero (sem avaliação)", 0],
  ])("rating %s não inventa nota 0.0", (_label, rating) => {
    render(<AnswerCard answer={answerWithRating(rating)} {...handlers} />);
    expect(screen.getByText("Eletricista do bairro")).toBeTruthy();
    expect(screen.queryByText("0.0")).toBeNull();
    expect(screen.queryByText(/^\d+\.\d$/)).toBeNull();
  });

  it("rating real continua exibido com uma casa decimal", () => {
    render(<AnswerCard answer={answerWithRating(4.26)} {...handlers} />);
    expect(screen.getByText("4.3")).toBeTruthy();
  });
});
