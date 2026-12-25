import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B (Comunidade/Achados): o detalhe afirmava "Publicação não
// encontrada" em erro de leitura, "Nenhum comentário ainda" em erro de
// comentários, e comemorava sucesso ao comentar/resolver mesmo quando o
// serviço devolvia null/false (sucesso falso, texto do comentário perdido).

const mocks = vi.hoisted(() => ({
  getPostById: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  toggleResolved: vi.fn(),
  toast: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: "lf-1" }),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/core/community-lost-found/services", () => ({
  lostFoundService: {
    getPostById: mocks.getPostById,
    getComments: mocks.getComments,
    createComment: mocks.createComment,
    toggleResolved: mocks.toggleResolved,
  },
}));
vi.mock("@/core/routing/hooks", () => ({
  useAppUrls: () => ({
    community: {
      lostAndFound: "/achados-perdidos",
      lostAndFoundDetail: (id: string) => `/achados-perdidos/${id}`,
    },
  }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: "autor-1" },
  }),
}));
vi.mock("@/core/community/moderation", () => ({
  CommunityReportContentDialog: () => null,
}));
vi.mock("@/core/community-lost-found/components/LostFoundLocationCard", () => ({
  LostFoundLocationCard: () => null,
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  ProfileService: class {
    async getProfilesSummary() {
      return [];
    }
  },
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));
vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: Record<string, unknown>) => (
      <div {...props}>{children as React.ReactNode}</div>
    ),
  },
}));

import AchadoPerdidoDetailPage from "@/core/community-lost-found/pages/AchadoPerdidoDetailPage";

const post = {
  id: "lf-1",
  autor_id: "autor-1",
  tipo: "perdido",
  titulo: "Chaveiro azul",
  descricao: "Perdi perto da praça",
  categoria: "chaves",
  local_perdido: "Praça central",
  data_perdido: "2026-12-17",
  imagens: [],
  location_id: null,
  resolvido: false,
  created_at: "2026-12-17T12:00:00.000Z",
  updated_at: "2026-12-17T12:00:00.000Z",
};

describe("onda 286B: detalhe de achado/perdido sem sucesso falso", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPostById.mockResolvedValue(post);
    mocks.getComments.mockResolvedValue({ items: [], truncated: false });
  });

  it("erro ao carregar o post mostra erro+retry, não 'não encontrada'", async () => {
    mocks.getPostById.mockRejectedValueOnce(new Error("timeout"));
    render(<AchadoPerdidoDetailPage />);
    expect(
      await screen.findByText(/Não foi possível carregar esta publicação/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Publicação não encontrada/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
  });

  it("ausência legítima continua 'não encontrada'", async () => {
    mocks.getPostById.mockResolvedValue(null);
    render(<AchadoPerdidoDetailPage />);
    expect(
      await screen.findByText(/Publicação não encontrada/i),
    ).toBeTruthy();
  });

  it("erro nos comentários não vira 'nenhum comentário' nem contador 0", async () => {
    mocks.getComments.mockRejectedValue(new Error("timeout"));
    render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    expect(
      await screen.findByText(/Não foi possível carregar os comentários/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Nenhum comentário ainda/i)).toBeNull();
    expect(screen.queryByText(/Comentários \(0\)/i)).toBeNull();
  });

  it("comentários truncados são sinalizados", async () => {
    mocks.getComments.mockResolvedValue({
      items: [
        {
          id: "c-1",
          post_id: "lf-1",
          autor_id: "autor-2",
          conteudo: "Vi perto do mercado",
          created_at: "2026-12-17T13:00:00.000Z",
        },
      ],
      truncated: true,
    });
    render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText(/Vi perto do mercado/i)).toBeTruthy();
    expect(screen.getByText(/comentários mais recentes não estão/i)).toBeTruthy();
  });

  it("comentar com falha (null) não comemora e preserva o texto", async () => {
    mocks.createComment.mockResolvedValue(null);
    render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    const box = screen.getByPlaceholderText(/Deixe um comentário/i);
    fireEvent.change(box, { target: { value: "Achei uma chave parecida" } });
    const buttons = screen.getAllByRole("button");
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive" }),
      ),
    );
    expect(mocks.toast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Comentário enviado!" }),
    );
    expect((box as HTMLTextAreaElement).value).toBe(
      "Achei uma chave parecida",
    );
  });

  it("resolver com falha (false) não comemora sucesso", async () => {
    mocks.toggleResolved.mockResolvedValue(false);
    render(<AchadoPerdidoDetailPage />);
    const button = await screen.findByRole("button", {
      name: /Marcar como resolvido/i,
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "destructive" }),
      ),
    );
    expect(mocks.toast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Marcado como resolvido!" }),
    );
  });

  it("resolver com sucesso continua comemorando", async () => {
    mocks.toggleResolved.mockResolvedValue(true);
    render(<AchadoPerdidoDetailPage />);
    const button = await screen.findByRole("button", {
      name: /Marcar como resolvido/i,
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocks.toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Marcado como resolvido!" }),
      ),
    );
  });
});
