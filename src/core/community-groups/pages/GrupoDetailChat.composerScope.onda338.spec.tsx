import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GrupoDetailChat } from "./GrupoDetailChat";

const session = vi.hoisted(() => ({
  activeProfile: { id: "profile-a" } as { id: string } | null,
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-a" } }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: session.activeProfile }),
}));

vi.mock("@/core/community-groups/hooks/useGroupQueries", () => {
  const mutation = () => ({
    isPending: false,
    mutate: vi.fn(),
    mutateAsync: vi.fn(async () => undefined),
  });
  return {
    useGroupMessages: () => ({ data: [], isLoading: false }),
    useSendGroupMessage: mutation,
    useDeleteGroupMessage: mutation,
    useUpdateGroupMessage: mutation,
    useReportGroupMessage: mutation,
    useToggleGroupMessageLike: mutation,
  };
});

vi.mock("@/core/moderation", () => ({
  COMMUNITY_REPORT_REASON_OPTIONS: [],
  ReportReasonDialog: () => null,
}));

function chat(groupId: string) {
  return (
    <GrupoDetailChat
      groupId={groupId}
      isMember
      canPost
      canModerate={false}
      canReact
      canReport
    />
  );
}

describe("GrupoDetailChat composer scope (onda 338B)", () => {
  it("does not carry the draft to another group", () => {
    session.activeProfile = { id: "profile-a" };
    const { rerender } = render(chat("group-a"));

    fireEvent.change(screen.getByLabelText("Mensagem para o grupo"), {
      target: { value: "rascunho do grupo A" },
    });
    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue(
      "rascunho do grupo A",
    );

    rerender(chat("group-b"));

    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue("");
    expect(
      screen.getByRole("button", { name: "Enviar mensagem" }),
    ).toBeDisabled();
  });

  it("does not carry the draft to another account in the same group", () => {
    session.activeProfile = { id: "profile-a" };
    const { rerender } = render(chat("group-a"));

    fireEvent.change(screen.getByLabelText("Mensagem para o grupo"), {
      target: { value: "rascunho da conta A" },
    });

    session.activeProfile = { id: "profile-b" };
    rerender(chat("group-a"));

    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue("");
  });

  it("keeps the draft while group and account stay the same", () => {
    session.activeProfile = { id: "profile-a" };
    const { rerender } = render(chat("group-a"));

    fireEvent.change(screen.getByLabelText("Mensagem para o grupo"), {
      target: { value: "continua aqui" },
    });
    rerender(chat("group-a"));

    expect(screen.getByLabelText("Mensagem para o grupo")).toHaveValue(
      "continua aqui",
    );
  });
});
