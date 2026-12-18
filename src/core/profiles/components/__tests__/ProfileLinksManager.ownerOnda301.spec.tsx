import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileLinksManager } from "../ProfileLinksManager";

const createLink = vi.fn();
const toast = vi.fn();

const profiles = [
  { id: "perfil-a", display_name: "Ana", handle: "ana", profile_type: "personal" },
  { id: "perfil-b", display_name: "Loja B", handle: "lojab", profile_type: "business" },
  { id: "perfil-c", display_name: "Loja C", handle: "lojac", profile_type: "business" },
];

vi.mock("../../hooks/useProfileLinks", () => ({
  useProfileLinks: () => ({
    links: [],
    loading: false,
    error: null,
    createLink,
    updateLink: vi.fn(),
    deleteLink: vi.fn(),
    refetch: vi.fn(),
  }),
}));

vi.mock("../../contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({ allProfiles: profiles }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast }),
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn(async () => true),
    ConfirmDialog: () => null,
  }),
}));

describe("ProfileLinksManager — formulário pertence ao perfil (onda 301A)", () => {
  beforeEach(() => {
    createLink.mockReset();
    toast.mockReset();
  });

  it("trocar o perfil ativo fecha o formulário aberto para o perfil anterior", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ProfileLinksManager profileId="perfil-a" />);

    await user.click(screen.getByRole("button", { name: /Adicionar Vínculo/ }));
    expect(screen.getByRole("button", { name: "Criar Vínculo" })).toBeTruthy();

    // Perfil ativo muda com o formulário aberto: a seleção feita para
    // perfil-a não pode ser enviada a partir de perfil-b.
    rerender(<ProfileLinksManager profileId="perfil-b" />);
    expect(screen.queryByRole("button", { name: "Criar Vínculo" })).toBeNull();
    expect(createLink).not.toHaveBeenCalled();
  });

  it("criar sem destino válido não chama createLink e avisa", async () => {
    const user = userEvent.setup();
    render(<ProfileLinksManager profileId="perfil-a" />);

    await user.click(screen.getByRole("button", { name: /Adicionar Vínculo/ }));
    await user.click(screen.getByRole("button", { name: "Criar Vínculo" }));

    expect(createLink).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
  });

  it("duplo clique em criar dispara uma única criação", async () => {
    const user = userEvent.setup();
    let resolveCreate: (value: { success: boolean }) => void = () => {};
    createLink.mockImplementation(
      () => new Promise((resolve) => { resolveCreate = resolve; }),
    );
    render(<ProfileLinksManager profileId="perfil-a" />);

    await user.click(screen.getByRole("button", { name: /Adicionar Vínculo/ }));
    await user.click(screen.getByLabelText("Perfil de Destino"));
    await user.click(await screen.findByRole("option", { name: /Loja B/ }));

    const createButton = screen.getByRole("button", { name: "Criar Vínculo" });
    await user.dblClick(createButton);

    expect(createLink).toHaveBeenCalledTimes(1);
    expect(createLink).toHaveBeenCalledWith("perfil-b", "owns", true, 0);
    await act(async () => resolveCreate({ success: true }));
  });
});
