import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 335B — lista de membros do grupo não corta em 50 sem acesso:
// a página seguinte é buscável (offset na consulta) e o painel oferece
// "Carregar mais" enquanto há membros além dos carregados.

const ROWS = Array.from({ length: 120 }, (_, index) => ({
  id: `member-${index + 1}`,
  group_id: "group-1",
  member_profile_id: `profile-${index + 1}`,
  role: "member",
  joined_at: "2026-12-01T10:00:00.000Z",
  profile: { id: `profile-${index + 1}`, name: `Membro ${index + 1}`, avatar_url: null },
}));

const rangeCalls: Array<[number, number]> = [];

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      let from = 0;
      let to = ROWS.length - 1;
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        range: (start: number, end: number) => {
          rangeCalls.push([start, end]);
          from = start;
          to = end;
          return builder;
        },
        limit: (count: number) => {
          to = from + count - 1;
          return builder;
        },
        then: (
          resolve: (value: { data: typeof ROWS; error: null }) => unknown,
        ) => resolve({ data: ROWS.slice(from, to + 1), error: null }),
      };
      return builder;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { GrupoDetailMembersPanel } from "./GrupoDetailMembersPanel";
import { SocialGroupInteractionsService } from "@/core/social/services/SocialGroupInteractionsService";
import type { GroupMemberItem } from "./GrupoDetailShared";

function makeMembers(count: number): GroupMemberItem[] {
  return ROWS.slice(0, count).map((row) => ({
    member_profile_id: row.member_profile_id,
    role: row.role,
    profile: { name: row.profile.name, avatar_url: null },
  })) as GroupMemberItem[];
}

describe("getGroupMembers — página seguinte alcançável", () => {
  it("offset 50 devolve os membros a partir do 51º, via range", async () => {
    rangeCalls.length = 0;
    const page = await SocialGroupInteractionsService.getGroupMembers(
      "group-1",
      51,
      50,
    );

    expect(rangeCalls).toEqual([[50, 100]]);
    expect(page).toHaveLength(51);
    expect(page[0].member_profile_id).toBe("profile-51");
    expect(page[50].member_profile_id).toBe("profile-101");
  });

  it("primeira página continua começando do primeiro membro", async () => {
    const page = await SocialGroupInteractionsService.getGroupMembers(
      "group-1",
      51,
    );

    expect(page[0].member_profile_id).toBe("profile-1");
    expect(page).toHaveLength(51);
  });
});

describe("GrupoDetailMembersPanel — carregar mais membros", () => {
  it("com membros além da página, avisa e oferece carregar mais", () => {
    const onLoadMoreMembers = vi.fn();
    render(
      <GrupoDetailMembersPanel
        members={makeMembers(50)}
        canManageRoles={false}
        canViewMembers
        onRoleChange={vi.fn()}
        hasMoreMembers
        loadingMoreMembers={false}
        onLoadMoreMembers={onLoadMoreMembers}
      />,
    );

    expect(
      screen.getByText(/Há mais membros neste grupo/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Carregar mais membros" }),
    );
    expect(onLoadMoreMembers).toHaveBeenCalledTimes(1);
  });

  it("sem página restante, não inventa aviso nem botão", () => {
    render(
      <GrupoDetailMembersPanel
        members={makeMembers(3)}
        canManageRoles={false}
        canViewMembers
        onRoleChange={vi.fn()}
        hasMoreMembers={false}
        loadingMoreMembers={false}
        onLoadMoreMembers={vi.fn()}
      />,
    );

    expect(screen.queryByText(/Há mais membros/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Carregar mais membros" }),
    ).not.toBeInTheDocument();
  });
});
