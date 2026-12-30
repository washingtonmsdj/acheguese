import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminCommunityAlertsBlockedTerms } from "./AdminCommunityAlertsBlockedTerms";
import { AdminCommunityAlertsReviewList } from "./AdminCommunityAlertsReviewList";
import { adminCommunityAlertsListState } from "./adminCommunityAlertsListState";

describe("adminCommunityAlertsListState (onda 327A)", () => {
  it("dado ausente é pending, nunca vazio", () => {
    expect(adminCommunityAlertsListState(undefined)).toBe("pending");
  });

  it("vazio só com leitura provada", () => {
    expect(adminCommunityAlertsListState([])).toBe("empty");
    expect(adminCommunityAlertsListState([{ id: "1" }])).toBe("ready");
  });

  it("fila de revisão em carga não afirma fila limpa", () => {
    render(
      <AdminCommunityAlertsReviewList
        reviewAlerts={undefined}
        isClearingReview={false}
        onClearReview={vi.fn()}
        onOpenRemoveDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/Carregando alertas sob revisao/)).toBeTruthy();
    expect(screen.queryByText(/Nenhum alerta sob revisao/)).toBeNull();
  });

  it("fila de revisão vazia provada afirma vazio", () => {
    render(
      <AdminCommunityAlertsReviewList
        reviewAlerts={[]}
        isClearingReview={false}
        onClearReview={vi.fn()}
        onOpenRemoveDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/Nenhum alerta sob revisao no momento/)).toBeTruthy();
  });

  it("termos em carga não afirmam nenhum termo e bloqueiam adicionar às cegas", () => {
    render(
      <AdminCommunityAlertsBlockedTerms
        blockedTerms={undefined}
        newBlockedTerm="spam"
        isAdding={false}
        isRemoving={false}
        isToggling={false}
        onNewBlockedTermChange={vi.fn()}
        onAddBlockedTerm={vi.fn()}
        onRemoveBlockedTerm={vi.fn()}
        onToggleBlockedTerm={vi.fn()}
      />,
    );
    expect(screen.getByText(/Carregando termos bloqueados/)).toBeTruthy();
    expect(screen.queryByText(/Nenhum termo bloqueado cadastrado/)).toBeNull();
    expect(
      (screen.getByRole("button", { name: /Adicionar/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("termos vazios provados afirmam vazio e liberam adicionar", () => {
    render(
      <AdminCommunityAlertsBlockedTerms
        blockedTerms={[]}
        newBlockedTerm="spam"
        isAdding={false}
        isRemoving={false}
        isToggling={false}
        onNewBlockedTermChange={vi.fn()}
        onAddBlockedTerm={vi.fn()}
        onRemoveBlockedTerm={vi.fn()}
        onToggleBlockedTerm={vi.fn()}
      />,
    );
    expect(screen.getByText(/Nenhum termo bloqueado cadastrado/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Adicionar/ }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
