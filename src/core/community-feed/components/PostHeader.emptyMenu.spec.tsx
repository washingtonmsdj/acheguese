import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PostHeader } from "./PostHeader";

const base = {
  authorName: "Maria Silva",
  city: "Salvador",
  neighborhood: "Pituba",
  timestamp: "ha 1 h",
};

describe("PostHeader menu de opcoes", () => {
  it("sem nenhuma acao disponivel nao exibe botao de menu morto", () => {
    render(<PostHeader {...base} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("post proprio sem editar/excluir nao exibe menu (denuncia nao se aplica)", () => {
    render(<PostHeader {...base} isOwnPost onReport={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("post de outro com denuncia exibe menu nomeado", () => {
    render(<PostHeader {...base} onReport={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Opções do post" }),
    ).toBeTruthy();
  });

  it("post proprio com excluir exibe menu nomeado", () => {
    render(<PostHeader {...base} isOwnPost onDelete={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Opções do post" }),
    ).toBeTruthy();
  });
});
