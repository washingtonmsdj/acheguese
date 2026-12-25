import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const reportsMock = vi.hoisted(() => ({ current: [] as unknown[] }));

vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useGroupMessageReports: () => ({
    data: {
      items: reportsMock.current,
      hasMore: reportsMock.current.length >= 50,
    },
  }),
  useUpdateGroupMessageReportStatus: () => ({ mutateAsync: vi.fn() }),
}));

import { GrupoDetailInfoPanel } from "./GrupoDetailInfoPanel";

function report(id: number, status: string) {
  return {
    id: `r${id}`,
    message_id: `m${id}`,
    reason: `Motivo ${id}`,
    status,
    created_at: "2026-12-18T10:00:00.000Z",
    message: null,
    moderation_history: [],
  };
}

function renderPanel() {
  return render(
    <GrupoDetailInfoPanel
      groupId="g1"
      group={{ name: "Grupo", created_at: "2026-01-01T00:00:00.000Z" }}
      membersCount={3}
      canModerate
      onCopyShareLink={vi.fn()}
    />,
  );
}

describe("GrupoDetailInfoPanel — fila de denúncias honesta (onda 325B)", () => {
  it("filtro padrão sem pendentes não afirma que não há denúncias", () => {
    reportsMock.current = [report(1, "resolved"), report(2, "dismissed")];
    renderPanel();
    expect(screen.queryByText("Sem denúncias no momento.")).toBeNull();
    expect(
      screen.getByText(/Nenhuma denúncia pendente\. Há 2 denúncia\(s\) em outros status\./),
    ).toBeTruthy();
  });

  it("sem nenhuma denúncia, o vazio continua afirmando ausência", () => {
    reportsMock.current = [];
    renderPanel();
    expect(screen.getByText("Sem denúncias no momento.")).toBeTruthy();
  });

  it("denúncias além das 8 primeiras são alcançáveis e o corte é avisado", () => {
    reportsMock.current = Array.from({ length: 10 }, (_, i) =>
      report(i + 1, "pending"),
    );
    renderPanel();
    expect(screen.queryByText("Motivo 9")).toBeNull();
    expect(screen.getByText(/Mostrando 8 de 10/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Mostrar mais/ }));
    expect(screen.getByText("Motivo 9")).toBeTruthy();
    expect(screen.getByText("Motivo 10")).toBeTruthy();
  });

  it("a contagem da página não é vendida como total", () => {
    reportsMock.current = Array.from({ length: 50 }, (_, i) =>
      report(i + 1, "pending"),
    );
    renderPanel();
    expect(screen.queryByText("50 no total")).toBeNull();
    expect(screen.getByText(/50 mais recentes — há mais/)).toBeTruthy();
    expect(
      screen.getByText(/apenas as 50 denúncias mais/),
    ).toBeTruthy();
  });
});
