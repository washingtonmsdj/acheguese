import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/core/community-groups/hooks/useGroupQueries", () => ({
  useGroupMessageReports: () => ({ data: [] }),
  useUpdateGroupMessageReportStatus: () => ({ mutateAsync: vi.fn() }),
}));

import { GrupoDetailInfoPanel } from "./GrupoDetailInfoPanel";
import { DEFAULT_GROUP_RULES } from "@/shared/constants/groupTaxonomy";

function renderPanel(rules: string | null) {
  return render(
    <GrupoDetailInfoPanel
      groupId="group-1"
      group={{
        name: "Moradores do Centro",
        description: "Grupo do bairro",
        category: "geral",
        rules,
        created_at: "2026-12-01T10:00:00.000Z",
      }}
      membersCount={3}
      canModerate={false}
      onCopyShareLink={vi.fn()}
    />,
  );
}

describe("GrupoDetailInfoPanel — regras do grupo", () => {
  it("grupo sem regras próprias não exibe as regras padrão como se fossem dele", () => {
    renderPanel(null);

    for (const rule of DEFAULT_GROUP_RULES) {
      expect(screen.queryByText(rule)).not.toBeInTheDocument();
    }
    expect(
      screen.getByText("Este grupo não definiu regras próprias."),
    ).toBeInTheDocument();
  });

  it("regras só com espaços também são ausência de regras", () => {
    renderPanel("  \n \n");

    for (const rule of DEFAULT_GROUP_RULES) {
      expect(screen.queryByText(rule)).not.toBeInTheDocument();
    }
    expect(
      screen.getByText("Este grupo não definiu regras próprias."),
    ).toBeInTheDocument();
  });

  it("regras próprias são exibidas como gravadas, sem completar com o padrão", () => {
    renderPanel("Sem spam.\nRespeite os vizinhos.");

    expect(screen.getByText("Sem spam.")).toBeInTheDocument();
    expect(screen.getByText("Respeite os vizinhos.")).toBeInTheDocument();
    for (const rule of DEFAULT_GROUP_RULES) {
      expect(screen.queryByText(rule)).not.toBeInTheDocument();
    }
    expect(
      screen.queryByText("Este grupo não definiu regras próprias."),
    ).not.toBeInTheDocument();
  });
});
