import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import EmailLogsPage from "../EmailLogsPage";

const useEmailMock = vi.fn();

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/core/notifications/hooks/useEmail", () => ({
  useEmail: (...args: unknown[]) => useEmailMock(...args),
}));

vi.mock("@/shared/components/seo/OperationalSeo", () => ({
  OperationalSeo: () => null,
}));

const baseState = {
  emailLogs: [],
  isLoadingLogs: false,
  logsError: null,
  refetchLogs: vi.fn(),
  retryCountdownSeconds: 0,
  isRetryCoolingDown: false,
};

describe("EmailLogsPage — erro não vira histórico vazio (onda 288B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha na leitura mostra erro com retry, nunca 'nenhum e-mail' nem stats 0", () => {
    const refetchLogs = vi.fn();
    useEmailMock.mockReturnValue({
      ...baseState,
      logsError: new Error("network down"),
      refetchLogs,
    });

    render(<EmailLogsPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /não foi possível carregar/i,
    );
    expect(
      screen.queryByText(/nenhum e-mail registrado/i),
    ).not.toBeInTheDocument();
    // Stats desconhecidas: "—", nunca 0 fabricado.
    expect(screen.getAllByText("—")).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: /tentar de novo/i }));
    expect(refetchLogs).toHaveBeenCalledTimes(1);
  });

  it("erro no refresh preserva a lista carregada e avisa que pode estar desatualizada", () => {
    useEmailMock.mockReturnValue({
      ...baseState,
      emailLogs: [
        {
          id: "log-1",
          user_id: "user-1",
          email: "a@b.com",
          subject: "Bem-vindo",
          template: "welcome",
          status: "sent",
          error_message: null,
          created_at: new Date().toISOString(),
        },
      ],
      logsError: new Error("network down"),
    });

    render(<EmailLogsPage />);

    expect(screen.getByText("Bem-vindo")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/desatualizad/i);
  });

  it("histórico vazio legítimo continua sendo vazio, sem alerta", () => {
    useEmailMock.mockReturnValue({ ...baseState });

    render(<EmailLogsPage />);

    expect(screen.getByText(/nenhum e-mail registrado/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
