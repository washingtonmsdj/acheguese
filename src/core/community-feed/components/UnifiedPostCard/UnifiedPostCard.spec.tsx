import { readFileSync, readdirSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { UnifiedPost } from "@/shared/types/posts";
import { UnifiedPostCard } from ".";

vi.mock("@/core/posts/hooks/usePostInteractions", () => ({
  usePostInteractions: () => ({
    state: { isLiked: false, isSaved: false, likesCount: 3 },
    isProcessing: false,
    handleLike: vi.fn(),
    handleSave: vi.fn(),
    handleShare: vi.fn(),
  }),
}));

const alerta = {
  id: "post-1",
  type: "alerta",
  author_profile_id: "autor",
  author_name: "Moradora Exemplo",
  content: "Sem água na parte alta.",
  location: { id: "l", name: "Santa Cruz", type: "district" },
  reach: "neighborhood",
  likes_count: 3,
  comments_count: 1,
  confirmations_count: 14,
  created_at: new Date().toISOString(),
} as unknown as UnifiedPost;

describe("UnifiedPostCard", () => {
  it("só informa as confirmações quando não há ação de confirmar", () => {
    render(<UnifiedPostCard post={alerta} />);
    expect(screen.getByText("14 vizinhos confirmaram")).toBeVisible();
    expect(screen.queryByRole("button", { name: /confirmar/i })).toBeNull();
    expect(screen.queryByText(/não vi isso/i)).toBeNull();
  });

  it("mostra o botão de confirmar quando ele faz alguma coisa", () => {
    const onConfirm = vi.fn();
    render(<UnifiedPostCard post={alerta} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(onConfirm).toHaveBeenCalledWith("post-1");
  });

  it("mostra tipo e bairro, e some com o menu vazio", () => {
    render(<UnifiedPostCard post={alerta} />);
    expect(screen.getByText("Alerta")).toHaveAttribute("data-subject", "alerta");
    expect(screen.getByText("Santa Cruz")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Mais opções do post" }),
    ).toBeNull();
  });

  it("só sinaliza o alcance que foge do bairro", () => {
    const { rerender } = render(<UnifiedPostCard post={alerta} />);
    expect(screen.queryByTestId("reach-badge")).toBeNull();
    rerender(<UnifiedPostCard post={{ ...alerta, reach: "city" }} />);
    expect(screen.getByTestId("reach-badge")).toHaveTextContent("Cidade");
  });

  it("no pedido de ajuda, o convite abre a mensagem para quem pediu", () => {
    const onSendMessage = vi.fn();
    render(
      <UnifiedPostCard
        post={{ ...alerta, type: "favor" }}
        currentUserId="vizinha"
        onSendMessage={onSendMessage}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Posso ajudar" }));
    expect(onSendMessage).toHaveBeenCalledWith("post-1", "autor");
  });

  it("não volta a ter cor fixa de um tema só", () => {
    const dir = "src/core/community-feed/components/UnifiedPostCard";
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".tsx") || file.includes(".spec.")) continue;
      expect(readFileSync(`${dir}/${file}`, "utf8"), file).not.toMatch(
        /text-white|text-gray-|bg-gray-|bg-\[#|#[0-9a-f]{6}|rgba\(/i,
      );
    }
  });
});
