import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 291B — AlertReportDialog: o ReportReasonDialog compartilhado
// engole o throw de onSubmit esperando que o domínio mostre o erro
// (comentário no componente). Este diálogo não mostrava nada:
// sucesso fechava mudo, falha ficava aberta muda. Agora cada
// desfecho tem feedback e a falha relança (diálogo segue aberto).

const { reportMock, toastSuccess, toastError, toastMessage } = vi.hoisted(
  () => ({
    reportMock: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastMessage: vi.fn(),
  }),
);

vi.mock("../hooks/useAlertReport", () => ({
  useAlertReport: () => ({ mutateAsync: reportMock }),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(toastMessage, {
    success: toastSuccess,
    error: toastError,
  }),
}));

vi.mock("@/core/moderation", () => ({
  ReportReasonDialog: () => null,
  reportReasonOptionsFromLabels: (labels: Record<string, string>) =>
    Object.entries(labels).map(([id, label]) => ({ id, label })),
}));

import { AlertReportDialog } from "./AlertReportDialog";

function submitHandler() {
  const element = AlertReportDialog({
    alertId: "44444444-4444-4444-8444-444444444444",
    open: true,
    onClose: vi.fn(),
  }) as { props: { onSubmit: (reason: string) => Promise<void> } };
  return element.props.onSubmit;
}

describe("AlertReportDialog — feedback por desfecho", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sucesso confirma ao usuário", async () => {
    reportMock.mockResolvedValue(true);
    await expect(submitHandler()("spam")).resolves.toBeUndefined();
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("já denunciado avisa que já existe denúncia, sem sucesso falso", async () => {
    reportMock.mockResolvedValue(false);
    await expect(submitHandler()("spam")).resolves.toBeUndefined();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastMessage).toHaveBeenCalledTimes(1);
    expect(String(toastMessage.mock.calls[0][0])).toMatch(/já denunciou/i);
  });

  it("falha mostra erro e relança para o diálogo seguir aberto", async () => {
    reportMock.mockRejectedValue(new Error("network down"));
    await expect(submitHandler()("spam")).rejects.toThrow("network down");
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(toastSuccess).not.toHaveBeenCalled();
  });
});
