import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationPreferences } from "@/core/notifications/services";

// Onda 294B: salvar preferências não pode sobrescrever edição feita durante
// o save nem vazar o resultado para outra conta trocada na mesma aba.
// Antes, onSuccess fazia setPreferences(saved) + setQueryData(user atual)
// incondicionalmente: a edição em voo sumia com "Preferências salvas"
// (sucesso falso) e o salvo da conta A caía na tela/cache da conta B.

function prefs(overrides: Partial<NotificationPreferences> = {}): NotificationPreferences {
  return {
    email_enabled: true,
    push_enabled: true,
    inapp_enabled: true,
    transactional_enabled: true,
    social_enabled: true,
    system_enabled: true,
    marketing_enabled: false,
    frequency: "immediate",
    quiet_hours_start: null,
    quiet_hours_end: null,
    quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
    ...overrides,
  };
}

const state = vi.hoisted(() => ({
  userId: "user-a",
  getByUser: new Map<string, unknown>(),
  patchDeferred: null as null | {
    resolve: (value: unknown) => void;
    reject: (reason: unknown) => void;
  },
  toast: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: state.userId } }),
}));

vi.mock("@/core/notifications/services", () => ({
  DEFAULT_NOTIFICATION_PREFERENCES: {
    email_enabled: true,
    push_enabled: true,
    inapp_enabled: true,
    transactional_enabled: true,
    social_enabled: true,
    system_enabled: true,
    marketing_enabled: false,
    frequency: "immediate",
    quiet_hours_start: null,
    quiet_hours_end: null,
    quiet_hours_days: [1, 2, 3, 4, 5, 6, 7],
  },
  NotificationPreferencesService: {
    get: vi.fn(async () => state.getByUser.get(state.userId)),
    patchAll: vi.fn(
      () =>
        new Promise((resolve, reject) => {
          state.patchDeferred = { resolve, reject };
        }),
    ),
  },
}));

vi.mock("@/app/components/notifications/PushNotificationSettings", () => ({
  PushNotificationSettings: () => null,
}));

vi.mock("@/modules/profile/components/AccountSettingsShell", () => ({
  AccountSettingsShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/core/routing/hooks/useAppUrls", () => ({
  useAppUrls: () => ({ auth: { login: "/login" } }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: state.toast }),
}));

vi.mock("react-router-dom", () => ({
  Navigate: () => null,
}));

vi.mock("react-helmet-async", () => ({
  Helmet: () => null,
}));

import NotificationPreferencesPage from "./NotificationPreferencesPage";

function renderPage(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <NotificationPreferencesPage />
    </QueryClientProvider>,
  );
}

function switchById(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`switch #${id} not found`);
  return el;
}

async function clickSave() {
  const buttons = await screen.findAllByRole("button", { name: /Salvar preferências/ });
  fireEvent.click(buttons[0]);
  await waitFor(() => expect(state.patchDeferred).not.toBeNull());
}

describe("NotificationPreferencesPage save race (onda 294B)", () => {
  beforeEach(() => {
    state.userId = "user-a";
    state.getByUser = new Map([
      ["user-a", prefs()],
      ["user-b", prefs({ marketing_enabled: true })],
    ]);
    state.patchDeferred = null;
    state.toast.mockClear();
  });

  it("edição durante o save não é sobrescrita pelo snapshot salvo", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    renderPage(queryClient);

    await waitFor(() => expect(switchById("email")).toBeTruthy());
    fireEvent.click(switchById("email")); // email off -> dirty
    await clickSave();

    // Enquanto salva, o usuário também desliga Interações.
    fireEvent.click(switchById("social"));
    expect(switchById("social").getAttribute("aria-checked")).toBe("false");

    await act(async () => {
      state.patchDeferred?.resolve(prefs({ email_enabled: false }));
    });

    // A edição em voo sobrevive e continua pendente de salvar.
    expect(switchById("social").getAttribute("aria-checked")).toBe("false");
    expect(switchById("email").getAttribute("aria-checked")).toBe("false");
    const saveButtons = await screen.findAllByRole("button", { name: /Salvar preferências/ });
    expect((saveButtons[0] as HTMLButtonElement).disabled).toBe(false);
  });

  it("troca de conta durante o save não vaza o salvo da conta anterior", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const { rerender } = renderPage(queryClient);

    await waitFor(() => expect(switchById("email")).toBeTruthy());
    fireEvent.click(switchById("email"));
    await clickSave();

    state.userId = "user-b";
    rerender(
      <QueryClientProvider client={queryClient}>
        <NotificationPreferencesPage />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(switchById("marketing").getAttribute("aria-checked")).toBe("true"),
    );

    await act(async () => {
      state.patchDeferred?.resolve(prefs({ email_enabled: false }));
    });

    // Tela e cache da conta B intactos; nenhum sucesso presumido nela.
    expect(switchById("marketing").getAttribute("aria-checked")).toBe("true");
    expect(switchById("email").getAttribute("aria-checked")).toBe("true");
    expect(
      queryClient.getQueryData(["notification-preferences", "user-b"]),
    ).toEqual(prefs({ marketing_enabled: true }));
    expect(state.toast).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: "Preferências salvas" }),
    );
  });
});
