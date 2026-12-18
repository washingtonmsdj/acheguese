import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  query: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    error: null as Error | null,
    refetch: vi.fn(),
  },
  sendMutateAsync: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "profile-1" } }),
}));
vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useGroupMessages: () => state.query,
  useSendGroupMessage: () => ({
    isPending: false,
    mutateAsync: state.sendMutateAsync,
  }),
  useDeleteGroupMessage: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useUpdateGroupMessage: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useReportGroupMessage: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useToggleGroupMessageLike: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/core/moderation", () => ({
  COMMUNITY_REPORT_REASON_OPTIONS: [],
  ReportReasonDialog: () => null,
}));
vi.mock("sonner", () => ({
  toast: { error: state.toastError, success: vi.fn() },
}));

import { GrupoDetailChat } from "./GrupoDetailChat";

const props = {
  isMember: true,
  canPost: true,
  canModerate: false,
  canReact: false,
  canReport: false,
};

describe("GrupoDetailChat erro≠vazio e dono do composer (onda 302b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.query = {
      data: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
    state.sendMutateAsync.mockResolvedValue(undefined);
  });

  it("erro ao carregar mostra erro com retry, não quebra nem finge vazio", () => {
    state.query = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("falha de rede"),
      refetch: vi.fn(),
    };
    render(<GrupoDetailChat groupId="grupo-a" {...props} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /não foi possível carregar/i,
    );
    expect(screen.queryByText("Nenhuma mensagem ainda")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(state.query.refetch).toHaveBeenCalledTimes(1);
  });

  it("trocar de grupo limpa rascunho do grupo anterior", () => {
    const { rerender } = render(
      <GrupoDetailChat groupId="grupo-a" {...props} />,
    );
    const textarea = screen.getByLabelText("Mensagem para o grupo");
    fireEvent.change(textarea, { target: { value: "segredo do grupo A" } });
    expect(textarea).toHaveValue("segredo do grupo A");

    rerender(<GrupoDetailChat groupId="grupo-b" {...props} />);
    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue("");
  });

  it("envio do grupo anterior resolvendo após a troca não limpa o rascunho novo nem mostra erro nele", async () => {
    let rejectSend: (error: Error) => void = () => {};
    state.sendMutateAsync.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectSend = reject;
        }),
    );
    const { rerender } = render(
      <GrupoDetailChat groupId="grupo-a" {...props} />,
    );
    fireEvent.change(screen.getByLabelText("Mensagem para o grupo"), {
      target: { value: "mensagem do A" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    expect(state.sendMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: "grupo-a" }),
    );

    rerender(<GrupoDetailChat groupId="grupo-b" {...props} />);
    fireEvent.change(screen.getByLabelText("Mensagem para o grupo"), {
      target: { value: "rascunho do B" },
    });

    await act(async () => {
      rejectSend(new Error("falhou"));
    });
    expect(state.toastError).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue(
      "rascunho do B",
    );
  });
});
