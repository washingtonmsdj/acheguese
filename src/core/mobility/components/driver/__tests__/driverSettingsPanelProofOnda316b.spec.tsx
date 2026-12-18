import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getMock = vi.fn();
const patchMock = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock(
  "@/core/notifications/services/NotificationPreferencesService",
  () => ({
    NotificationPreferencesService: {
      get: (...args: unknown[]) => getMock(...args),
      patchChannels: (...args: unknown[]) => patchMock(...args),
    },
  }),
);

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

import { DriverSettingsPanel } from "../DriverSettingsPanel";

const PREFS = {
  email_enabled: true,
  push_enabled: false,
  inapp_enabled: true,
  transactional_enabled: true,
  social_enabled: true,
  system_enabled: true,
  marketing_enabled: false,
  frequency: "immediate",
  quiet_hours_start: null,
  quiet_hours_end: null,
  quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
};

describe("DriverSettingsPanel proof (onda 316B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMock.mockResolvedValue({ ...PREFS });
  });

  it("confirma sucesso só quando o recibo prova o valor pedido", async () => {
    patchMock.mockResolvedValue({ ...PREFS, push_enabled: true });
    render(<DriverSettingsPanel />);

    const pushSwitch = await screen.findByRole("switch", {
      name: /Notificações push/,
    });
    expect(pushSwitch.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(pushSwitch);

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledTimes(1));
    expect(patchMock).toHaveBeenCalledWith({ push_enabled: true });
    expect(
      screen
        .getByRole("switch", { name: /Notificações push/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("recibo divergente não vira sucesso e a tela mostra o estado do servidor", async () => {
    // Servidor responde sem erro, mas push continua desligado.
    patchMock.mockResolvedValue({ ...PREFS, push_enabled: false });
    render(<DriverSettingsPanel />);

    fireEvent.click(
      await screen.findByRole("switch", { name: /Notificações push/ }),
    );

    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("switch", { name: /Notificações push/ })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("recibo malformado não vira sucesso nem substitui o estado provado", async () => {
    patchMock.mockResolvedValue({ ...PREFS, push_enabled: "true" });
    render(<DriverSettingsPanel />);

    fireEvent.click(
      await screen.findByRole("switch", { name: /Notificações push/ }),
    );

    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole("switch", { name: /Notificações push/ })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("leitura inicial malformada é indisponível, não switch ligado por truthiness", async () => {
    getMock.mockResolvedValue({ ...PREFS, push_enabled: "false" });
    render(<DriverSettingsPanel />);

    expect(
      await screen.findByText("Preferências indisponíveis"),
    ).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
