import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateGroupDialog } from "@/shared/components/grupos/CreateGroupDialog";
import { parseGroupRulesText } from "@/core/community-groups/groupCreateWriteGate";
import { DEFAULT_GROUP_RULES } from "@/shared/constants/groupTaxonomy";

function renderDialog(rules: string) {
  return render(
    <CreateGroupDialog
      open
      onOpenChange={vi.fn()}
      newGroup={{
        name: "Avisos do bairro",
        description: "",
        category: "geral",
        is_private: false,
        rules,
      }}
      onUpdateGroup={vi.fn()}
      creating={false}
      onSubmit={vi.fn()}
    />,
  );
}

describe("criar grupo — regras apagadas não ressuscitam (onda 331B)", () => {
  it("textarea com regras limpas fica vazia, sem repovoar o padrão", () => {
    renderDialog("");
    const textarea = screen.getByLabelText(/Regras do grupo/) as HTMLTextAreaElement;
    expect(textarea.value).toBe("");
    expect(textarea.value).not.toContain(DEFAULT_GROUP_RULES[0]);
  });

  it("regras digitadas pelo usuário são preservadas", () => {
    renderDialog("Sem spam\nRespeito sempre");
    const textarea = screen.getByLabelText(/Regras do grupo/) as HTMLTextAreaElement;
    expect(textarea.value).toBe("Sem spam\nRespeito sempre");
  });

  it("texto limpo/só espaços vira lista vazia (grava null no portão), nunca o padrão", () => {
    expect(parseGroupRulesText("")).toEqual([]);
    expect(parseGroupRulesText("  \n \n")).toEqual([]);
    expect(parseGroupRulesText(undefined)).toEqual([]);
    expect(parseGroupRulesText(" Sem spam \n\n Respeito ")).toEqual([
      "Sem spam",
      "Respeito",
    ]);
  });

  it("submit não substitui regras limpas pelo padrão", () => {
    const hook = readFileSync(
      "src/core/community-groups/hooks/useGrupos.ts",
      "utf8",
    );
    expect(hook).toContain("parseGroupRulesText(newGroup.rules)");
    expect(hook).not.toContain(": DEFAULT_GROUP_RULES,");
  });
});
