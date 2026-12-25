import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 322B (Comunidade-2): o badge das seções de alertas/problemas
// exibia o tamanho da página (limit 10/5) como se fosse o total da
// região — com 25 alertas ativos, afirmava "10". A seção pede
// limit+1, mostra só a página e marca "10+"/"5+" quando há mais.

const mocks = vi.hoisted(() => ({
  alerts: [] as { id: string }[],
  issues: [] as { id: string }[],
  alertsLimit: undefined as number | undefined,
  issuesLimit: undefined as number | undefined,
}));

vi.mock("../config/alertConfig", () => ({ COMMUNITY_ALERTS_ENABLED: true }));
vi.mock("../hooks/useAlerts", () => ({
  useAlerts: ({ limit }: { limit?: number }) => {
    mocks.alertsLimit = limit;
    return { data: mocks.alerts, isLoading: false };
  },
}));
vi.mock("./AlertCard", () => ({
  AlertCard: ({ alert }: { alert: { id: string } }) => <div>alert-{alert.id}</div>,
}));
vi.mock("./AlertCardSkeleton", () => ({ AlertCardSkeleton: () => null }));
vi.mock("./CreateAlertModal", () => ({ CreateAlertModal: () => null }));

vi.mock("../../../community-issues/config/issueConfig", () => ({
  COMMUNITY_ISSUES_ENABLED: true,
}));
vi.mock("../../../community-issues/hooks/useIssues", () => ({
  useIssues: ({ limit }: { limit?: number }) => {
    mocks.issuesLimit = limit;
    return { data: mocks.issues, isLoading: false };
  },
}));
vi.mock("../../../community-issues/components/IssueCard", () => ({
  IssueCard: ({ issue }: { issue: { id: string } }) => <div>issue-{issue.id}</div>,
}));
vi.mock("../../../community-issues/components/IssueCardSkeleton", () => ({
  IssueCardSkeleton: () => null,
}));
vi.mock("../../../community-issues/components/CreateIssueModal", () => ({
  CreateIssueModal: () => null,
}));

import { AlertFeedSection } from "./AlertFeedSection";
import { IssueFeedSection } from "../../../community-issues/components/IssueFeedSection";

const territoryFilter = { scope: "location", location_id: "loc-1" } as never;
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

beforeEach(() => {
  mocks.alerts = [];
  mocks.issues = [];
  mocks.alertsLimit = undefined;
  mocks.issuesLimit = undefined;
});

describe("AlertFeedSection — badge não afirma total falso", () => {
  it("com mais alertas que a página: pede limit+1, mostra 10 e badge '10+'", () => {
    mocks.alerts = items(11);
    render(
      <AlertFeedSection territoryFilter={territoryFilter} city="Salvador" locationId="loc-1" />,
    );
    expect(mocks.alertsLimit).toBe(11);
    expect(screen.getByText("10+")).toBeTruthy();
    expect(screen.getAllByText(/^alert-/)).toHaveLength(10);
  });

  it("com exatamente a página cheia: badge '10' sem '+'", () => {
    mocks.alerts = items(10);
    render(
      <AlertFeedSection territoryFilter={territoryFilter} city="Salvador" locationId="loc-1" />,
    );
    expect(screen.getByText("10")).toBeTruthy();
    expect(screen.queryByText("10+")).toBeNull();
    expect(screen.getAllByText(/^alert-/)).toHaveLength(10);
  });

  it("com poucos alertas: badge é a contagem real", () => {
    mocks.alerts = items(3);
    render(
      <AlertFeedSection territoryFilter={territoryFilter} city="Salvador" locationId="loc-1" />,
    );
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getAllByText(/^alert-/)).toHaveLength(3);
  });
});

describe("IssueFeedSection — badge não afirma total falso", () => {
  it("com mais problemas que a página: pede limit+1, mostra 5 e badge '5+'", () => {
    mocks.issues = items(6);
    render(
      <IssueFeedSection territoryFilter={territoryFilter} city="Salvador" locationId="loc-1" />,
    );
    expect(mocks.issuesLimit).toBe(6);
    expect(screen.getByText("5+")).toBeTruthy();
    expect(screen.getAllByText(/^issue-/)).toHaveLength(5);
  });

  it("com exatamente a página cheia: badge '5' sem '+'", () => {
    mocks.issues = items(5);
    render(
      <IssueFeedSection territoryFilter={territoryFilter} city="Salvador" locationId="loc-1" />,
    );
    expect(screen.getByText("5")).toBeTruthy();
    expect(screen.queryByText("5+")).toBeNull();
    expect(screen.getAllByText(/^issue-/)).toHaveLength(5);
  });
});
