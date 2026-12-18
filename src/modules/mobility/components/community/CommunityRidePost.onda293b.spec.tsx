import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));

import {
  CommunityRidePost,
  type CommunityRidePostData,
} from "./CommunityRidePost";

const post: CommunityRidePostData = {
  id: "post-1",
  authorName: "Vizinha",
  content: "Vou ao centro amanha cedo",
  intent: "offering",
  createdAt: "2026-12-18T00:00:00.000Z",
  interestedCount: 2,
};

describe("CommunityRidePost handleJoin (onda 293b mobilidade)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("falha na persistencia nao marca interesse nem afirma sucesso", async () => {
    const onJoin = vi.fn().mockRejectedValue(new Error("rls"));
    render(
      <CommunityRidePost post={post} currentUserId="u1" onJoin={onJoin} />,
    );

    fireEvent.click(screen.getByText("Quero essa carona!"));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByText(/Interesse\s+registrado/)).toBeNull();
    expect(screen.getByText("2 interessados")).toBeTruthy();
    // Botao volta a ficar acionavel para nova tentativa.
    expect(
      (screen.getByText("Quero essa carona!").closest("button") as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });

  it("so marca interesse e sucesso apos a persistencia resolver", async () => {
    let resolveJoin!: () => void;
    const onJoin = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveJoin = resolve;
        }),
    );
    render(
      <CommunityRidePost post={post} currentUserId="u1" onJoin={onJoin} />,
    );

    fireEvent.click(screen.getByText("Quero essa carona!"));

    expect(onJoin).toHaveBeenCalledWith("post-1");
    expect(screen.getByText("Registrando...")).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByText(/Interesse\s+registrado/)).toBeNull();

    resolveJoin();
    await waitFor(() =>
      expect(screen.getByText(/Interesse\s+registrado/)).toBeTruthy(),
    );
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(screen.getByText("3 interessados")).toBeTruthy();
  });

  it("sem onJoin ligado, nao afirma sucesso (fail-closed)", async () => {
    render(<CommunityRidePost post={post} currentUserId="u1" />);

    fireEvent.click(screen.getByText("Quero essa carona!"));

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.queryByText(/Interesse\s+registrado/)).toBeNull();
  });
});
