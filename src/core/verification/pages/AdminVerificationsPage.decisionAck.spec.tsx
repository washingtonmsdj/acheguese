import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminVerificationsPage from "./AdminVerificationsPage";
import type { VerificationReviewItem } from "@/core/verification/types";

const item: VerificationReviewItem = {
  id: "ver-1",
  profile_id: "profile-1",
  verification_type: "resident",
  status: "pending",
  document_url: null,
  document_type: null,
  notes: null,
  review_reason: null,
  submitted_at: "2026-12-18T00:00:00.000Z",
  reviewed_at: null,
  reviewed_by: null,
  created_at: "2026-12-18T00:00:00.000Z",
  updated_at: "2026-12-18T00:00:00.000Z",
  display_name: "Moradora Teste",
  avatar_url: null,
};

function section(items: VerificationReviewItem[]) {
  return {
    items,
    total: items.length,
    state: items.length > 0 ? "ready" : "empty",
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  };
}

const hookState = {
  sections: {
    pending: section([item]),
    approved: section([]),
    rejected: section([]),
    revoked: section([]),
  },
  stats: { total: 1, pending: 1, approved: 0, rejected: 0, revoked: 0 },
  statsState: "ready",
  refetchStats: vi.fn(),
  isApproving: false,
  isRejecting: false,
  isRevoking: false,
  approve: vi.fn(),
  reject: vi.fn(),
  revoke: vi.fn(),
};

vi.mock("@/core/verification/hooks/useVerifications", () => ({
  useVerifications: () => hookState,
}));

vi.mock("@/core/verification/components/VerificationCard", () => ({
  VerificationCard: ({
    onApprove,
    onReject,
  }: {
    onApprove?: () => void;
    onReject?: () => void;
  }) => (
    <div>
      {onApprove ? (
        <button type="button" onClick={onApprove}>
          abrir aprovacao
        </button>
      ) : null}
      {onReject ? (
        <button type="button" onClick={onReject}>
          abrir rejeicao
        </button>
      ) : null}
    </div>
  ),
}));

function completeChecklist() {
  for (const label of [
    "Dados do perfil conferem com a solicitacao",
    "Comprovantes/documentos foram revisados",
    "Territorio do perfil esta coerente com a comunidade",
    "Validacao anti-fraude foi aplicada",
  ]) {
    fireEvent.click(screen.getByLabelText(label));
  }
}

describe("AdminVerificationsPage — decisão só fecha com ack (onda 331A)", () => {
  beforeEach(() => {
    hookState.isApproving = false;
    hookState.isRejecting = false;
    hookState.isRevoking = false;
    hookState.approve.mockReset();
    hookState.reject.mockReset();
    hookState.revoke.mockReset();
  });

  it("rejeição recusada pelo servidor mantém diálogo, motivo e checklist", () => {
    render(<AdminVerificationsPage />);
    fireEvent.click(screen.getByText("abrir rejeicao"));
    completeChecklist();
    const reason = screen.getByLabelText(/Motivo da rejeicao/);
    fireEvent.change(reason, {
      target: { value: "documento ilegivel para conferencia" },
    });

    fireEvent.click(screen.getByText("Confirmar rejeicao"));

    expect(hookState.reject).toHaveBeenCalledTimes(1);
    const [payload, options] = hookState.reject.mock.calls[0];
    expect(payload).toEqual({
      verificationId: "ver-1",
      reason: "documento ilegivel para conferencia",
    });
    // Sem ack ainda: diálogo aberto com o trabalho do admin intacto.
    expect(screen.getByText("Rejeitar verificacao")).toBeTruthy();
    expect(
      (screen.getByLabelText(/Motivo da rejeicao/) as HTMLTextAreaElement)
        .value,
    ).toBe("documento ilegivel para conferencia");

    // Falha do servidor não fecha nem limpa; só o sucesso fecha.
    options.onError?.(new Error("recusado"));
    expect(screen.getByText("Rejeitar verificacao")).toBeTruthy();
    act(() => options.onSuccess());
    expect(screen.queryByText("Rejeitar verificacao")).toBeNull();
  });

  it("aprovação só fecha no onSuccess", () => {
    render(<AdminVerificationsPage />);
    fireEvent.click(screen.getByText("abrir aprovacao"));
    completeChecklist();
    fireEvent.click(screen.getByText("Confirmar aprovacao"));

    expect(hookState.approve).toHaveBeenCalledTimes(1);
    expect(hookState.approve.mock.calls[0][0]).toBe("ver-1");
    expect(screen.getByText("Aprovar verificacao")).toBeTruthy();

    act(() => hookState.approve.mock.calls[0][1].onSuccess());
    expect(screen.queryByText("Aprovar verificacao")).toBeNull();
  });

  it("durante a decisão, Cancelar fica travado", () => {
    hookState.isRejecting = true;
    render(<AdminVerificationsPage />);
    fireEvent.click(screen.getByText("abrir rejeicao"));

    const cancel = screen.getByText("Cancelar") as HTMLButtonElement;
    expect(cancel.disabled).toBe(true);
    fireEvent.click(cancel);
    expect(screen.getByText("Rejeitar verificacao")).toBeTruthy();
  });
});
