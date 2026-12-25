import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  type Listener = () => void;
  const listeners = new Set<Listener>();
  const session: {
    user: { id: string; email: string; emailConfirmed: boolean; createdAt: string } | null;
    activeProfile: unknown;
    profiles: Array<Record<string, unknown>>;
  } = { user: null, activeProfile: null, profiles: [] };
  return {
    session,
    listeners,
    notify: () => listeners.forEach((listener) => listener()),
    createDPORequest: vi.fn(),
  };
});

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({
    // Espelha o produtor real: user_metadata só traz city/neighborhood,
    // nunca full_name (useAuth.ts).
    user: mocks.session.user
      ? { ...mocks.session.user, user_metadata: { city: "", neighborhood: "" } }
      : null,
  }),
}));

vi.mock("@/core/session/state/SessionState", () => ({
  SessionState: {
    getState: () => mocks.session,
    subscribe: (listener: () => void) => {
      mocks.listeners.add(listener);
      return () => mocks.listeners.delete(listener);
    },
  },
}));

vi.mock("@/core/privacy", () => ({
  PrivacyService: { createDPORequest: mocks.createDPORequest },
}));
vi.mock("@/shared/components/seo/SEO", () => ({ SEO: () => null }));
vi.mock("@/app/components/public/PublicInfoPageShell", () => ({
  PublicInfoPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  InfoLinks: () => null,
  InfoSection: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));
vi.mock("@/shared/components/security/TurnstileWidget", () => ({
  TurnstileWidget: () => null,
}));
vi.mock("@/shared/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import DPOContactPage from "../DPOContactPage";

function personalProfile(userId: string, displayName: string) {
  return { id: `profile-${userId}`, userId, profileType: "personal", displayName, name: displayName };
}

function setSession(userId: string | null, email = "", displayName = "") {
  mocks.session.user = userId
    ? { id: userId, email, emailConfirmed: true, createdAt: "2026-01-01T00:00:00Z" }
    : null;
  mocks.session.profiles = userId ? [personalProfile(userId, displayName)] : [];
  mocks.session.activeProfile = mocks.session.profiles[0] ?? null;
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DPOContactPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const nameInput = () => screen.getByLabelText("Nome completo") as HTMLInputElement;
const emailInput = () => screen.getByLabelText("E-mail") as HTMLInputElement;

describe("DPOContactPage identidade do titular (onda 296A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setSession(null);
  });

  it("pré-preenche nome do perfil pessoal e e-mail quando a sessão carrega após o mount", () => {
    renderPage();
    expect(nameInput().value).toBe("");
    expect(emailInput().value).toBe("");

    act(() => {
      setSession("user-a", "a@exemplo.com", "Ana Titular");
      mocks.notify();
    });

    expect(nameInput().value).toBe("Ana Titular");
    expect(emailInput().value).toBe("a@exemplo.com");
  });

  it("não mantém a identidade anterior ao trocar de conta ou sair", () => {
    setSession("user-a", "a@exemplo.com", "Ana Titular");
    renderPage();
    expect(emailInput().value).toBe("a@exemplo.com");

    act(() => {
      setSession("user-b", "b@exemplo.com", "Beto Titular");
      mocks.notify();
    });
    expect(nameInput().value).toBe("Beto Titular");
    expect(emailInput().value).toBe("b@exemplo.com");

    act(() => {
      setSession(null);
      mocks.notify();
    });
    expect(nameInput().value).toBe("");
    expect(emailInput().value).toBe("");
  });

  it("não sobrescreve nome/e-mail digitados quando a sessão chega depois", () => {
    renderPage();
    fireEvent.change(nameInput(), { target: { value: "Nome Digitado" } });
    fireEvent.change(emailInput(), { target: { value: "digitado@exemplo.com" } });

    act(() => {
      setSession("user-a", "a@exemplo.com", "Ana Titular");
      mocks.notify();
    });

    expect(nameInput().value).toBe("Nome Digitado");
    expect(emailInput().value).toBe("digitado@exemplo.com");
  });
});
