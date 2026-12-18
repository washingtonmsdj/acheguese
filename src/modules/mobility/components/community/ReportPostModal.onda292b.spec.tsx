import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogHeader: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  DialogTitle: ({ children }: { children: React.ReactNode }) => (
    <h2>{children}</h2>
  ),
  DialogDescription: ({ children }: { children: React.ReactNode }) => (
    <p>{children}</p>
  ),
  DialogFooter: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

import { ReportPostModal } from "./ReportPostModal";

describe("ReportPostModal (onda 292b mobilidade)", () => {
  it("falha na persistencia mantem o modal aberto e declara o erro", async () => {
    const onReport = vi
      .fn()
      .mockRejectedValue(new Error("Nao foi possivel enviar a denuncia."));
    const onOpenChange = vi.fn();
    render(
      <ReportPostModal
        open
        onOpenChange={onOpenChange}
        onReport={onReport}
        postContent="carona suspeita"
      />,
    );

    fireEvent.click(screen.getByText("Informação Falsa"));
    fireEvent.click(screen.getByText("Enviar Denúncia"));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "Nao foi possivel enviar a denuncia.",
      ),
    );
    // Motivo enviado e o id SSOT, nao o legado "fake".
    expect(onReport).toHaveBeenCalledWith("misinformation", undefined);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("so fecha apos a denuncia persistir", async () => {
    let resolveReport!: () => void;
    const onReport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveReport = resolve;
        }),
    );
    const onOpenChange = vi.fn();
    render(
      <ReportPostModal
        open
        onOpenChange={onOpenChange}
        onReport={onReport}
        postContent="spam no feed"
      />,
    );

    fireEvent.click(screen.getByText("Spam ou Propaganda"));
    fireEvent.click(screen.getByText("Enviar Denúncia"));

    expect(onReport).toHaveBeenCalledWith("spam", undefined);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    resolveReport();
    await waitFor(() =>
      expect(onOpenChange).toHaveBeenCalledWith(false),
    );
  });
});
