import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GrupoDetailMembersPanel } from "./GrupoDetailMembersPanel";
import type { GroupMemberItem } from "./GrupoDetailShared";

// Onda 346B — troca de função de membro do grupo é single-flight por membro:
// mudar o select de novo enquanto a escrita está em voo disparava uma segunda
// mutação concorrente para o mesmo membro; a ordem de conclusão podia inverter
// o resultado (a última escolha do moderador perdia para a primeira) e cada
// conclusão exibia "Função atualizada". Outro membro continua livre, e falha
// libera o select sem rejeição solta.

const MEMBERS: GroupMemberItem[] = [
  {
    member_profile_id: "profile-ana",
    role: "member",
    profile: { name: "Ana", avatar_url: null },
  },
  {
    member_profile_id: "profile-beto",
    role: "member",
    profile: { name: "Beto", avatar_url: null },
  },
];

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("GrupoDetailMembersPanel — troca de função single-flight por membro", () => {
  it("segunda mudança do mesmo membro em voo não dispara outra escrita; outro membro segue livre", async () => {
    const first = deferred();
    const onRoleChange = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(undefined);

    render(
      <GrupoDetailMembersPanel
        members={MEMBERS}
        canManageRoles
        canViewMembers
        currentProfileId="profile-moderador"
        onRoleChange={onRoleChange}
      />,
    );

    const anaSelect = screen.getByLabelText("Alterar função de Ana");
    const betoSelect = screen.getByLabelText("Alterar função de Beto");

    fireEvent.change(anaSelect, { target: { value: "admin" } });
    expect(onRoleChange).toHaveBeenCalledTimes(1);
    expect(onRoleChange).toHaveBeenCalledWith("profile-ana", "admin");
    expect(anaSelect).toBeDisabled();
    expect(betoSelect).not.toBeDisabled();

    // Tentativa de mudar de novo o mesmo membro enquanto grava: ignorada.
    fireEvent.change(anaSelect, { target: { value: "moderator" } });
    expect(onRoleChange).toHaveBeenCalledTimes(1);

    // Outro membro não fica bloqueado pela escrita da Ana.
    fireEvent.change(betoSelect, { target: { value: "moderator" } });
    expect(onRoleChange).toHaveBeenCalledTimes(2);
    expect(onRoleChange).toHaveBeenLastCalledWith("profile-beto", "moderator");

    await act(async () => {
      first.resolve();
    });
    expect(anaSelect).not.toBeDisabled();
  });

  it("falha da escrita libera o select do membro (sem travar nem rejeição solta)", async () => {
    const failing = deferred();
    const onRoleChange = vi.fn().mockReturnValue(failing.promise);

    render(
      <GrupoDetailMembersPanel
        members={MEMBERS}
        canManageRoles
        canViewMembers
        currentProfileId="profile-moderador"
        onRoleChange={onRoleChange}
      />,
    );

    const anaSelect = screen.getByLabelText("Alterar função de Ana");
    fireEvent.change(anaSelect, { target: { value: "admin" } });
    expect(anaSelect).toBeDisabled();

    await act(async () => {
      failing.reject(new Error("sem permissão"));
    });
    expect(anaSelect).not.toBeDisabled();
    expect(onRoleChange).toHaveBeenCalledTimes(1);
  });
});
