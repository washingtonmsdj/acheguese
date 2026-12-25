import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 337B: com mais registros além da janela de 50, a página precisa
// avisar o truncamento e não apresentar a janela como "Total" fechado.

const state = vi.hoisted(() => ({
  emailLogs: [] as unknown[],
  hasMoreEmailLogs: false,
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
    hasMoreEmailLogs: state.hasMoreEmailLogs,
    isLoadingLogs: false,
    logsError: null,
    refetchLogs: vi.fn(),
    retryCountdownSeconds: 0,
    isRetryCoolingDown: false,
  }),
}));

import EmailLogsPage from "../EmailLogsPage";

function logs(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `log-${i}`,
    user_id: "user-1",
    email: "a@b.c",
    subject: `Assunto ${i}`,
    template: "welcome",
    status: "sent",
    error_message: null,
    created_at: "2026-12-18T00:00:00.000Z",
  }));
}

describe("EmailLogsPage truncamento avisado (onda 337B)", () => {
  beforeEach(() => {
    state.emailLogs = [];
    state.hasMoreEmailLogs = false;
  });

  it("hasMore: avisa registros anteriores e Total vira 50+", () => {
    state.emailLogs = logs(50);
    state.hasMoreEmailLogs = true;
    render(<EmailLogsPage />);
    expect(screen.getByRole("status")).toHaveTextContent(
      /registros anteriores não exibidos/i,
    );
    expect(screen.getByText("50+")).toBeTruthy();
  });

  it("sem hasMore: nenhum aviso e Total é o número exato", () => {
    state.emailLogs = logs(2);
    render(<EmailLogsPage />);
    expect(screen.queryByText(/registros anteriores não exibidos/i)).toBeNull();
    expect(screen.queryByText("2+")).toBeNull();
  });
});
