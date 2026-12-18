import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  emailLogs: [] as unknown[],
  isLoadingLogs: false,
  logsError: null as Error | null,
  refetchLogs: vi.fn(),
}));

vi.mock("@/shared/components/seo/OperationalSeo", () => ({
  OperationalSeo: () => null,
}));
vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/notifications/hooks/useEmail", () => ({
  useEmail: () => ({
    emailLogs: state.emailLogs,
    isLoadingLogs: state.isLoadingLogs,
    logsError: state.logsError,
    refetchLogs: state.refetchLogs,
    retryCountdownSeconds: 0,
    isRetryCoolingDown: false,
  }),
}));

import EmailLogsPage from "../EmailLogsPage";

describe("EmailLogsPage erro ≠ vazio (onda 320B)", () => {
  beforeEach(() => {
    state.emailLogs = [];
    state.isLoadingLogs = false;
    state.logsError = null;
    state.refetchLogs.mockClear();
  });

  it("erro de leitura não vira 'nenhum e-mail' nem estatística zero", () => {
    state.logsError = new Error("rede");
    render(<EmailLogsPage />);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /não foi possível carregar o histórico/i,
    );
    expect(screen.queryByText(/nenhum e-mail registrado/i)).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /tentar de novo/i })[0]);
    expect(state.refetchLogs).toHaveBeenCalled();
  });

  it("vazio legítimo continua vazio, sem alerta", () => {
    render(<EmailLogsPage />);
    expect(screen.getByText(/nenhum e-mail registrado/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("created_at inválido não derruba a lista", () => {
    state.emailLogs = [
      {
        id: "log-1",
        user_id: "user-1",
        email: "a@b.c",
        subject: "Assunto",
        template: "welcome",
        status: "sent",
        error_message: null,
        created_at: "não-é-data",
      },
    ];
    render(<EmailLogsPage />);
    expect(screen.getByText("Assunto")).toBeTruthy();
    expect(screen.queryByText(/invalid/i)).toBeNull();
  });
});
