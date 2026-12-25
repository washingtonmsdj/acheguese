import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 340B (Comunidade-2/Achados): o detalhe nao amarrava estado ao id da
// rota nem ao perfil ativo. Trocar de publicacao sem desmontar (mesma rota)
// mantinha rascunho/comentarios/post da anterior -- comentar enviava o texto
// pensado para A na publicacao B -- e a leitura lenta de A resolvia depois
// da de B e sobrescrevia a tela (URL de B, conteudo e acoes de A).

const mocks = vi.hoisted(() => ({
  routeId: "lf-a",
  profileId: "autor-1",
  getPostById: vi.fn(),
  getComments: vi.fn(),
  createComment: vi.fn(),
  toggleResolved: vi.fn(),
  toast: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ id: mocks.routeId }),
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
    community: { lostAndFound: "/achados-perdidos" },
  }),
}));
vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    user: { id: "user-1" },
    activeProfile: { id: mocks.profileId },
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

function makePost(id: string, titulo: string) {
  return {
    id,
    autor_id: "autor-1",
    tipo: "perdido",
    titulo,
    descricao: "Descricao",
    categoria: "chaves",
    local_perdido: "Praca central",
    data_perdido: "2026-12-17",
    imagens: [],
    resolvido: false,
    created_at: "2026-12-17T12:00:00.000Z",
  };
}

// Array com items/hasMore: satisfaz o contrato da base e o da onda 328B.
function emptyComments() {
  const items: unknown[] = [];
  return Object.assign(items, { items, hasMore: false, truncated: false });
}

describe("onda 340B: detalhe de achado/perdido amarrado a id+perfil", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.routeId = "lf-a";
    mocks.profileId = "autor-1";
    mocks.getPostById.mockImplementation(async (id: string) =>
      id === "lf-b"
        ? makePost("lf-b", "Mochila verde")
        : makePost("lf-a", "Chaveiro azul"),
    );
    mocks.getComments.mockResolvedValue(emptyComments());
  });

  it("trocar de publicacao zera o rascunho e mostra so a nova", async () => {
    const { rerender } = render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    const box = screen.getByPlaceholderText(/Deixe um comentário/i);
    fireEvent.change(box, { target: { value: "Vi seu chaveiro na praca" } });
    expect((box as HTMLTextAreaElement).value).toBe("Vi seu chaveiro na praca");

    mocks.routeId = "lf-b";
    rerender(<AchadoPerdidoDetailPage />);

    expect(await screen.findByText("Mochila verde")).toBeTruthy();
    expect(screen.queryByText("Chaveiro azul")).toBeNull();
    const boxB = screen.getByPlaceholderText(/Deixe um comentário/i);
    expect((boxB as HTMLTextAreaElement).value).toBe("");
  });

  it("trocar de perfil ativo zera o rascunho da conta anterior", async () => {
    const { rerender } = render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    const box = screen.getByPlaceholderText(/Deixe um comentário/i);
    fireEvent.change(box, { target: { value: "Rascunho da conta A" } });

    mocks.profileId = "autor-2";
    rerender(<AchadoPerdidoDetailPage />);

    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    const boxB = screen.getByPlaceholderText(/Deixe um comentário/i);
    expect((boxB as HTMLTextAreaElement).value).toBe("");
  });

  it("mesma publicacao e mesmo perfil preservam o rascunho", async () => {
    const { rerender } = render(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Chaveiro azul")).toBeTruthy();
    const box = screen.getByPlaceholderText(/Deixe um comentário/i);
    fireEvent.change(box, { target: { value: "Rascunho em curso" } });

    rerender(<AchadoPerdidoDetailPage />);

    const boxB = screen.getByPlaceholderText(/Deixe um comentário/i);
    expect((boxB as HTMLTextAreaElement).value).toBe("Rascunho em curso");
  });

  it("leitura lenta da publicacao anterior nao sobrescreve a nova", async () => {
    let resolveA: (value: unknown) => void = () => {};
    mocks.getPostById.mockImplementation((id: string) =>
      id === "lf-b"
        ? Promise.resolve(makePost("lf-b", "Mochila verde"))
        : new Promise((resolve) => {
            resolveA = resolve;
          }),
    );
    const { rerender } = render(<AchadoPerdidoDetailPage />);

    mocks.routeId = "lf-b";
    rerender(<AchadoPerdidoDetailPage />);
    expect(await screen.findByText("Mochila verde")).toBeTruthy();

    await act(async () => {
      resolveA(makePost("lf-a", "Chaveiro azul"));
    });
    await waitFor(() =>
      expect(screen.getByText("Mochila verde")).toBeTruthy(),
    );
    expect(screen.queryByText("Chaveiro azul")).toBeNull();
  });
});
