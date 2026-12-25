import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PostMetrics } from "./PostMetrics";

describe("PostMetrics (onda 305B)", () => {
  it("expoe um unico compartilhar honesto, sem repostar/mensagem inventados", () => {
    const onShare = vi.fn();
    render(
      <PostMetrics
        likesCount={3}
        commentsCount={2}
        sharesCount={5}
        onLike={vi.fn()}
        onComment={vi.fn()}
        onSave={vi.fn()}
        onShare={onShare}
        onReport={vi.fn()}
      />,
    );

    const shareButtons = screen.getAllByRole("button", {
      name: /compartilhar/i,
    });
    expect(shareButtons).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: /repostar|mensagem/i }),
    ).toBeNull();
    expect(shareButtons[0]).toHaveTextContent("5");

    fireEvent.click(shareButtons[0]);
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it("acoes icon-only tem nome acessivel real", () => {
    render(
      <PostMetrics
        likesCount={0}
        commentsCount={0}
        isSaved
        onLike={vi.fn()}
        onComment={vi.fn()}
        onSave={vi.fn()}
        onShare={vi.fn()}
        onReport={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("button", { name: /remover dos salvos/i }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: /denunciar/i }),
    ).toBeVisible();
  });

  it("sem handlers nao renderiza botao morto, mas mantem as metricas", () => {
    render(<PostMetrics likesCount={7} commentsCount={4} sharesCount={9} />);

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText("7")).toBeVisible();
    expect(screen.getByText("4")).toBeVisible();
    expect(screen.getByText("9")).toBeVisible();
  });
});
