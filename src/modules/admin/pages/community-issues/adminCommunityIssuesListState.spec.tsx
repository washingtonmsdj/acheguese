import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  clampIssuesPage,
  issuesTableState,
  reviewQueueState,
} from "./adminCommunityIssuesListState";
import { AdminCommunityIssuesReviewList } from "./AdminCommunityIssuesReviewList";
import { AdminCommunityIssuesTable } from "./AdminCommunityIssuesTable";
import type { IssueAdminItem } from "./AdminCommunityIssues.types";

const issue: IssueAdminItem = {
  id: "i1",
  title: "Buraco na via",
  description: "Descricao",
  category: "buraco_via",
  neighborhood_display: "Centro",
  city: "Salvador",
  status: "aberto",
  priority: "alta",
  support_count: 3,
  report_count: 5,
  created_at: "2026-12-18T10:00:00.000Z",
  under_review: true,
  reports: [],
};

describe("adminCommunityIssuesListState (onda 326A)", () => {
  it("carga ou dado ausente nao afirma fila de revisao vazia", () => {
    expect(reviewQueueState({ isLoading: true, reviewIssues: undefined })).toBe("pending");
    expect(reviewQueueState({ isLoading: false, reviewIssues: undefined })).toBe("pending");
    expect(reviewQueueState({ isLoading: false, reviewIssues: [] })).toBe("empty");
    expect(reviewQueueState({ isLoading: false, reviewIssues: [issue] })).toBe("ready");
  });

  it("tabela so afirma vazio com pagina provada sem linhas", () => {
    expect(issuesTableState({ isLoading: true, issuesData: undefined })).toBe("pending");
    expect(issuesTableState({ isLoading: false, issuesData: undefined })).toBe("pending");
    expect(
      issuesTableState({ isLoading: false, issuesData: { data: [] } }),
    ).toBe("empty");
    expect(
      issuesTableState({ isLoading: false, issuesData: { data: [issue] } }),
    ).toBe("ready");
  });

  it("pagina alem do fim volta para a ultima pagina provada", () => {
    expect(clampIssuesPage(5, 2)).toBe(2);
    expect(clampIssuesPage(5, 0)).toBe(1);
    expect(clampIssuesPage(1, 3)).toBe(1);
    expect(clampIssuesPage(0, 3)).toBe(1);
  });

  it("fila de revisao em carga nao mostra 'nenhum sob revisao'", () => {
    render(
      <AdminCommunityIssuesReviewList
        reviewIssues={undefined}
        isLoading
        isClearingReview={false}
        onClearReview={vi.fn()}
        onOpenRemoveDialog={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Nenhum issue sob revisao/)).toBeNull();
    expect(screen.getByText(/Carregando issues sob revisao/)).toBeTruthy();
  });

  it("fila de revisao vazia provada mostra o vazio", () => {
    render(
      <AdminCommunityIssuesReviewList
        reviewIssues={[]}
        isLoading={false}
        isClearingReview={false}
        onClearReview={vi.fn()}
        onOpenRemoveDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/Nenhum issue sob revisao/)).toBeTruthy();
  });

  it("tabela com pagina provada vazia afirma o vazio dos filtros", () => {
    render(
      <AdminCommunityIssuesTable
        issuesData={{ data: [], page: 1, totalPages: 0 }}
        isLoading={false}
        page={1}
        isClearingReview={false}
        onPageChange={vi.fn()}
        onClearReview={vi.fn()}
        onOpenStatusDialog={vi.fn()}
        onOpenRemoveDialog={vi.fn()}
      />,
    );
    expect(screen.getByText(/Nenhum issue encontrado/)).toBeTruthy();
  });
});
