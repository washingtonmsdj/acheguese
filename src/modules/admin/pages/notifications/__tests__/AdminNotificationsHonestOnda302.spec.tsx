import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { formatPercent, getTypeCount } from "../AdminNotifications.helpers";
import { AdminNotificationsSidePanels } from "../AdminNotificationsSidePanels";
import { AdminNotificationsStatsGrid } from "../AdminNotificationsStatsGrid";

const noop = () => undefined;

function renderSidePanels(overrides: Record<string, unknown> = {}) {
  return render(
    <AdminNotificationsSidePanels
      topTypes={[]}
      templateStats={[]}
      statsError={false}
      settingsError={false}
      channelError={false}
      templateError={false}
      statsLoading={false}
      settingsLoading={false}
      channelLoading={false}
      templateLoading={false}
      onRetryStats={noop}
      onRetrySettings={noop}
      onRetryChannel={noop}
      onRetryTemplate={noop}
      {...overrides}
    />,
  );
}

const zeroSettings = {
  totalUsersWithSettings: 0,
  emailEnabled: 0,
  pushEnabled: 0,
  weeklyDigestEnabled: 0,
  newMessagesEnabled: 0,
  communityUpdatesEnabled: 0,
  businessUpdatesEnabled: 0,
};

const zeroChannels = {
  totalPushSubscriptions: 0,
  activePushSubscriptions: 0,
  inactivePushSubscriptions: 0,
  usersWithPushSubscriptions: 0,
  emailSent24h: 0,
  emailDelivered24h: 0,
  emailFailed24h: 0,
};

describe("formatPercent (onda 302)", () => {
  it("sem denominador medido nao inventa 0%", () => {
    expect(formatPercent(0, 0)).toBe("N/A");
    expect(formatPercent(3, 0)).toBe("N/A");
  });

  it("contagem inconsistente nao vira percentual", () => {
    expect(formatPercent(11, 10)).toBe("N/A");
    expect(formatPercent(-1, 10)).toBe("N/A");
    expect(formatPercent(Number.NaN, 10)).toBe("N/A");
    expect(formatPercent(5, Number.NaN)).toBe("N/A");
  });

  it("percentual real com denominador", () => {
    expect(formatPercent(0, 10)).toBe("0%");
    expect(formatPercent(1, 4)).toBe("25%");
    expect(formatPercent(10, 10)).toBe("100%");
  });

  it("getTypeCount nao propaga NaN para a ordenacao", () => {
    expect(getTypeCount({ a: Number.NaN }, "a")).toBe(0);
    expect(getTypeCount({ a: 7 }, "a")).toBe(7);
    expect(getTypeCount(undefined, "a")).toBe(0);
  });
});

describe("AdminNotificationsSidePanels (onda 302)", () => {
  it("carregando nao afirma vazio, 0% nem zero de canais", () => {
    renderSidePanels({ statsLoading: true, settingsLoading: true, channelLoading: true });
    expect(screen.getByText(/Carregando distribuicao/)).toBeTruthy();
    expect(screen.getByText(/Carregando preferencias/)).toBeTruthy();
    expect(screen.getByText(/Carregando canais/)).toBeTruthy();
    expect(screen.queryByText("Sem dados de tipos")).toBeNull();
    expect(screen.queryByText("0%")).toBeNull();
    expect(screen.queryByText("Total de subscriptions push")).toBeNull();
  });

  it("zero confirmado: distribuicao vazia e aderencia N/A (sem denominador)", () => {
    renderSidePanels({ settingsStats: zeroSettings, channelStats: zeroChannels });
    expect(screen.getByText("Sem dados de tipos")).toBeTruthy();
    expect(screen.getAllByText("N/A")).toHaveLength(6);
    expect(screen.queryByText("0%")).toBeNull();
    expect(screen.getByText("Total de subscriptions push")).toBeTruthy();
  });

  it("aderencia real com denominador", () => {
    renderSidePanels({
      settingsStats: { ...zeroSettings, totalUsersWithSettings: 4, emailEnabled: 1, pushEnabled: 4 },
      channelStats: zeroChannels,
    });
    expect(screen.getByText("25%")).toBeTruthy();
    expect(screen.getByText("100%")).toBeTruthy();
  });
});

describe("AdminNotificationsStatsGrid (onda 302)", () => {
  it("sem medicao nao afirma zero nem percentual", () => {
    render(
      <AdminNotificationsStatsGrid
        statsError={false}
        settingsError={false}
        channelError={false}
        statsLoading={false}
        settingsLoading={false}
        channelLoading={false}
      />,
    );
    expect(screen.getAllByText("--")).toHaveLength(6);
    expect(screen.queryByText(/0% com push ativo/)).toBeNull();
    expect(screen.queryByText(/0 criadas/)).toBeNull();
  });

  it("settings zerados confirmados nao viram 0% de push", () => {
    render(
      <AdminNotificationsStatsGrid
        settingsStats={zeroSettings}
        statsError={false}
        settingsError={false}
        channelError={false}
        statsLoading={false}
        settingsLoading={false}
        channelLoading={false}
      />,
    );
    expect(screen.getByText("Nenhum usuario com settings")).toBeTruthy();
    expect(screen.queryByText(/0% com push ativo/)).toBeNull();
  });
});
