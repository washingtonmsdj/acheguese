import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GrupoCard } from "@/shared/components/grupos/GrupoCard";
import { GrupoDetailMembersPanel } from "@/core/community-groups/pages/GrupoDetailMembersPanel";
import { resolveGroupMemberVisibility } from "@/shared/utils/groupMemberVisibility";

const baseGroup = {
  id: "g1",
  name: "Vizinhos da Rua A",
  category: "geral",
  created_at: "2020-01-01T00:00:00.000Z",
  members_count: 42,
  is_private: false,
  is_member: false,
};

const members = [
  {
    member_profile_id: "p1",
    role: "admin",
    profile: { name: "Maria Vizinha", avatar_url: null },
  },
];

describe("member_visibility do grupo (onda 347B)", () => {
  it("card não mostra a quantidade para não-membro quando a visibilidade é oculta", () => {
    render(
      <GrupoCard
        group={{ ...baseGroup, member_visibility: "hidden" }}
        variant="grid"
        onClick={vi.fn()}
      />,
    );
    expect(screen.queryByText(/42 membros/)).toBeNull();
  });

  it("card não mostra a quantidade para não-membro quando é visível só para membros", () => {
    render(
      <GrupoCard
        group={{ ...baseGroup, member_visibility: "members" }}
        variant="grid"
        onClick={vi.fn()}
      />,
    );
    expect(screen.queryByText(/42 membros/)).toBeNull();
  });

  it("card mostra a quantidade quando a política é só quantidade pública", () => {
    render(
      <GrupoCard
        group={{ ...baseGroup, member_visibility: "members_count_public" }}
        variant="grid"
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByText(/42 membros/)).toBeTruthy();
  });

  it("card mostra a quantidade para membro mesmo com visibilidade oculta", () => {
    render(
      <GrupoCard
        group={{ ...baseGroup, is_member: true, member_visibility: "hidden" }}
        variant="grid"
        onClick={vi.fn()}
      />,
    );
    expect(screen.getByText(/42 membros/)).toBeTruthy();
  });

  it("painel não lista nomes para quem não pode ver os membros", () => {
    render(
      <GrupoDetailMembersPanel
        members={members}
        canManageRoles={false}
        canViewMembers={false}
        onRoleChange={vi.fn()}
      />,
    );
    expect(screen.queryByText("Maria Vizinha")).toBeNull();
    expect(screen.getByText(/visível apenas para membros/i)).toBeTruthy();
  });

  it("painel lista os membros para quem pode ver", () => {
    render(
      <GrupoDetailMembersPanel
        members={members}
        canManageRoles={false}
        canViewMembers
        onRoleChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Maria Vizinha")).toBeTruthy();
  });
  it("helper: público libera lista; ausente segue o default; desconhecido é fail-closed", () => {
    expect(resolveGroupMemberVisibility("public", false)).toEqual({
      canViewCount: true,
      canViewList: true,
    });
    expect(resolveGroupMemberVisibility(null, false)).toEqual({
      canViewCount: true,
      canViewList: false,
    });
    expect(resolveGroupMemberVisibility("ninguem", false)).toEqual({
      canViewCount: false,
      canViewList: false,
    });
    expect(resolveGroupMemberVisibility("hidden", true)).toEqual({
      canViewCount: true,
      canViewList: true,
    });
  });
});
