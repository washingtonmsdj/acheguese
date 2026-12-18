import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GrupoDetailInfoPanel } from "./GrupoDetailInfoPanel";

const reportsByGroup: Record<string, unknown[]> = {
  "grupo-a": [
    {
      id: "denuncia-a-pendente",
      message_id: "msg-a1",
      reason: "Denúncia A pendente",
      status: "pending",
      created_at: "2026-12-18T10:00:00.000Z",
    },
    {
      id: "denuncia-a-resolvida",
      message_id: "msg-a2",
      reason: "Denúncia A resolvida",
      status: "resolved",
      created_at: "2026-12-18T10:00:00.000Z",
    },
  ],
  "grupo-b": [
    {
      id: "denuncia-b-pendente",
      message_id: "msg-b1",
      reason: "Denúncia B pendente",
      status: "pending",
      created_at: "2026-12-18T10:00:00.000Z",
    },
  ],
};

vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useGroupMessageReports: (groupId: string | undefined) => ({
    data: {
      items: groupId ? (reportsByGroup[groupId] ?? []) : [],
      hasMore: false,
    },
  }),
  useUpdateGroupMessageReportStatus: () => ({ mutateAsync: vi.fn() }),
}));

const group = { name: "Grupo", created_at: "2026-01-01T00:00:00.000Z" };

function panel(groupId: string, viewerProfileId: string) {
  return (
    <GrupoDetailInfoPanel
      groupId={groupId}
      viewerProfileId={viewerProfileId}
      group={group}
      membersCount={10}
      canModerate
      onCopyShareLink={vi.fn()}
    />
  );
}

describe("GrupoDetailInfoPanel — escopo da fila de denúncias (onda 342B)", () => {
  it("trocar de grupo zera filtro e seleção da fila anterior", () => {
    const { rerender } = render(panel("grupo-a", "perfil-1"));

    fireEvent.click(screen.getByRole("button", { name: "Resolvidas" }));
    expect(screen.getByText("Denúncia A resolvida")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver detalhe" }));
    expect(screen.getByText("Detalhe da denúncia")).toBeTruthy();

    rerender(panel("grupo-b", "perfil-1"));

    // Filtro volta ao padrão (Pendentes): a pendente do grupo B aparece.
    expect(
      screen
        .getByRole("button", { name: "Pendentes" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Denúncia B pendente")).toBeTruthy();
    expect(screen.queryByText("Detalhe da denúncia")).toBeNull();
  });

  it("trocar de conta no mesmo grupo zera filtro e seleção", () => {
    const { rerender } = render(panel("grupo-a", "perfil-1"));

    fireEvent.click(screen.getByRole("button", { name: "Ver detalhe" }));
    expect(screen.getByText("Detalhe da denúncia")).toBeTruthy();

    rerender(panel("grupo-a", "perfil-2"));

    expect(screen.queryByText("Detalhe da denúncia")).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Pendentes" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("mesmo grupo e mesma conta preservam filtro e seleção", () => {
    const { rerender } = render(panel("grupo-a", "perfil-1"));

    fireEvent.click(screen.getByRole("button", { name: "Resolvidas" }));
    fireEvent.click(screen.getByRole("button", { name: "Ver detalhe" }));

    rerender(panel("grupo-a", "perfil-1"));

    expect(
      screen
        .getByRole("button", { name: "Resolvidas" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Detalhe da denúncia")).toBeTruthy();
  });
});
