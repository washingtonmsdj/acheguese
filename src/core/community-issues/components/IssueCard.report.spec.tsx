import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CommunityIssuePublic } from "../domain/types";

const reportIssue = vi.fn();
let dialogProps: Record<string, unknown> | null = null;

vi.mock("../services/CommunityIssueService", () => ({
  communityIssueService: { reportIssue: (...args: unknown[]) => reportIssue(...args) },
}));

vi.mock("../hooks/useIssueSupport", () => ({
  useIssueSupport: () => ({
    canSupport: true,
    isSupporting: false,
    supportCount: 3,
    toggleSupport: vi.fn(),
    isPending: false,
  }),
}));

vi.mock("@/core/moderation", () => ({
  ReportReasonDialog: (props: Record<string, unknown>) => {
    dialogProps = props;
    return props.open ? <div data-testid="report-dialog" /> : null;
  },
  reportReasonOptionsFromLabels: (labels: Record<string, string>) =>
    Object.entries(labels).map(([value, label]) => ({ value, label })),
}));

import { IssueCard } from "./IssueCard";

const ISSUE = {
  id: "11111111-1111-4111-8111-111111111111",
  author_profile_id: "author-1",
  location_id: "loc-1",
  category: "outro",
  status: "aberto",
  priority: "media",
  title: "Buraco na via",
  description: "Buraco grande perto da esquina",
  images: [],
  neighborhood: "Centro",
  neighborhood_display: "Centro",
  city: "Salvador",
  support_count: 3,
  report_count: 0,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
} as CommunityIssuePublic;

function renderCard() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <IssueCard issue={ISSUE} />
    </QueryClientProvider>,
  );
}

describe("IssueCard — denúncia alcançável (onda 302B)", () => {
  beforeEach(() => {
    reportIssue.mockReset();
    dialogProps = null;
  });

  it("botão Reportar existe sem prop do pai e abre o diálogo", () => {
    renderCard();
    expect(screen.queryByTestId("report-dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reportar abuso" }));
    expect(screen.getByTestId("report-dialog")).toBeTruthy();
    expect(dialogProps?.contentLabel).toBe("problema urbano");
    expect(dialogProps?.reasonOptions).toContainEqual({ value: "spam", label: "Spam" });
  });

  it("envio chama reportIssue com id e motivo; recusa (false) rejeita, sem sucesso falso", async () => {
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Reportar abuso" }));
    const onSubmit = dialogProps?.onSubmit as (reason: string) => Promise<void>;

    reportIssue.mockResolvedValueOnce(true);
    await expect(onSubmit("spam")).resolves.toBeUndefined();
    expect(reportIssue).toHaveBeenCalledWith({ issue_id: ISSUE.id, reason: "spam" });

    reportIssue.mockResolvedValueOnce(false);
    await expect(onSubmit("spam")).rejects.toThrow("Denuncia nao aceita.");
  });
});
