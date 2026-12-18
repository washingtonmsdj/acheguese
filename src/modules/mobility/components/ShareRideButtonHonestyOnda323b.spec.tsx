import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  profileId: "profile-1" as string | null,
  mutateAsync: vi.fn(),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({
    activeProfile: state.profileId ? { id: state.profileId } : null,
  }),
}));
vi.mock("@/core/safety", () => ({
  useRideShare: () => ({
    createShare: { mutateAsync: state.mutateAsync, isPending: false },
  }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/shared/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
}));
vi.mock("@/shared/components/ui/button", () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));
vi.mock("@/shared/components/ui/input", () => ({
  Input: (props: any) => <input {...props} />,
}));

import { ShareRideButton } from "./ShareRideButton";

const ride = (id: string) =>
  ({ id, origin: "Origem", destination: "Destino" }) as any;

const receipt = (over: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    id: "share-1",
    rideId: "ride-1",
    createdBy: "profile-1",
    status: "active",
    shareToken: "tok-1",
    shareUrl: "https://exemplo/track/tok-1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...over,
  },
});

async function open() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /Compartilhar corrida/ }));
  });
}

describe("ShareRideButton: link provado, vigente e desta corrida (onda323b)", () => {
  beforeEach(() => {
    state.profileId = "profile-1";
    state.mutateAsync = vi.fn();
  });
  afterEach(() => vi.useRealTimers());

  it("recibo valido exibe o link e reabrir vigente nao recria", async () => {
    state.mutateAsync.mockResolvedValue(receipt());
    render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.getByDisplayValue("https://exemplo/track/tok-1")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    });
    await open();
    expect(state.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByDisplayValue("https://exemplo/track/tok-1")).toBeTruthy();
  });

  it("recibo ja expirado nao vira link utilizavel", async () => {
    state.mutateAsync.mockResolvedValue(
      receipt({ expiresAt: new Date(Date.now() - 1000).toISOString() }),
    );
    render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
    expect(screen.getByText(/Não foi possível criar o link/)).toBeTruthy();
  });

  it("recibo de outra corrida ou revogado nao vira link", async () => {
    state.mutateAsync.mockResolvedValue(receipt({ rideId: "ride-2" }));
    const { unmount } = render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
    unmount();
    state.mutateAsync.mockResolvedValue(receipt({ status: "revoked" }));
    render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
    expect(screen.getByText(/Não foi possível criar o link/)).toBeTruthy();
  });

  it("link que vence com dialogo aberto sai de cena e oferece novo", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
    state.mutateAsync.mockResolvedValue(
      receipt({ expiresAt: new Date(Date.now() + 1000).toISOString() }),
    );
    render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.getByDisplayValue("https://exemplo/track/tok-1")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(1001);
    });
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
    expect(screen.getByText(/expirou\. Gere um novo link/)).toBeTruthy();
  });

  it("troca de corrida nao reapresenta link da anterior; retry cria da nova", async () => {
    state.mutateAsync
      .mockResolvedValueOnce(receipt())
      .mockResolvedValueOnce(
        receipt({
          id: "share-2",
          rideId: "ride-2",
          shareToken: "tok-2",
          shareUrl: "https://exemplo/track/tok-2",
        }),
      );
    const { rerender } = render(<ShareRideButton ride={ride("ride-1")} />);
    await open();
    expect(screen.getByDisplayValue("https://exemplo/track/tok-1")).toBeTruthy();
    rerender(<ShareRideButton ride={ride("ride-2")} />);
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    });
    expect(state.mutateAsync).toHaveBeenLastCalledWith({
      rideId: "ride-2",
      createdBy: "profile-1",
    });
    expect(screen.getByDisplayValue("https://exemplo/track/tok-2")).toBeTruthy();
  });

  it("resposta tardia de corrida anterior e descartada", async () => {
    let resolve!: (value: unknown) => void;
    state.mutateAsync.mockReturnValue(
      new Promise((res) => {
        resolve = res;
      }),
    );
    const { rerender } = render(<ShareRideButton ride={ride("ride-1")} />);
    fireEvent.click(screen.getByRole("button", { name: /Compartilhar corrida/ }));
    rerender(<ShareRideButton ride={ride("ride-2")} />);
    await act(async () => {
      resolve(receipt());
    });
    expect(screen.queryByDisplayValue("https://exemplo/track/tok-1")).toBeNull();
  });
});
