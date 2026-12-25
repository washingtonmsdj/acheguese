import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  updateBusiness: vi.fn(),
}));

vi.mock("@/modules/business/dashboard/businessDashboardContext", () => ({
  useActiveBusinessDashboardContext: () => mocks.context,
}));
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/profiles/contexts/multi-profile-runtime-context", () => ({
  useMultiProfileContext: () => ({ effectiveProfile: null }),
}));
vi.mock("@/core/profiles/components/ActiveProfileBadge", () => ({
  ActiveProfileBadge: () => null,
}));
vi.mock("@/core/public-identity/hooks/useIdentitySaveLogger", () => ({
  useIdentitySaveLogger: () => ({
    logAttempt: vi.fn(),
    logSuccess: vi.fn(),
    logError: vi.fn(),
  }),
}));
vi.mock("@/modules/business/hooks/useBusinessEdit", () => ({
  useBusinessEdit: () => ({
    updateBusiness: mocks.updateBusiness,
    isLoading: false,
  }),
  useBusinessEditImageUpload: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));
vi.mock("@/modules/business/components/identity/BusinessSlugSection", () => ({
  BusinessSlugSection: () => null,
}));
vi.mock("@/modules/business/components/identity/useBusinessSlugSaveGuard", () => ({
  useBusinessSlugSaveGuard: ({ onSave }: { onSave: () => void }) => ({
    triggerSave: onSave,
    confirmProps: {},
  }),
}));
vi.mock("@/core/public-identity/components/IdentityChangeConfirmDialog", () => ({
  IdentityChangeConfirmDialog: () => null,
}));
vi.mock("@/modules/business/components/coverage", () => ({
  BusinessCoverageSettings: () => null,
}));
vi.mock("@/modules/business/components/edit/StepProgress", () => ({
  StepProgress: () => null,
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-router-dom")>();
  return { ...original, useNavigate: () => vi.fn() };
});

import { MemoryRouter } from "react-router-dom";
import EditarEmpresaPage from "./EditarEmpresaPage";

const page = () => (
  <MemoryRouter>
    <EditarEmpresaPage />
  </MemoryRouter>
);

function setContext() {
  mocks.context = {
    businessId: "biz-1",
    business: {
      profile_id: "biz-1",
      business_data_id: "data-1",
      location_id: "loc-1",
      name: "Padaria Central",
      description: "Descrição válida da empresa",
      category: "restaurante",
      phone: "71999999999",
      whatsapp: "",
      email: "",
      address: {},
      business_address: "Rua A, 10",
      website: "",
      instagram: "",
      facebook: "",
      slug: "padaria-central",
      logo_url: "",
      banner_url: "",
      formas_pagamento: [],
      especialidades: [],
      facilidades: [],
      modos_atendimento: ["presencial"],
      is_verified: false,
    },
  };
}

async function goToStep3() {
  render(page());
  fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
  await screen.findByLabelText(/WhatsApp/);
  fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
  return screen.findByRole("button", { name: /Salvar alterações/ });
}

describe("EditarEmpresaPage — erro de validação nunca é silencioso (onda 340A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setContext();
  });

  it("site sem protocolo mostra o erro no passo 3 e não salva", async () => {
    const save = await goToStep3();
    fireEvent.change(screen.getByLabelText(/Site/), {
      target: { value: "padaria.example.com.br" },
    });
    fireEvent.click(save);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(mocks.updateBusiness).not.toHaveBeenCalled();
  });

  it("e-mail inválido não deixa avançar e aparece no próprio passo", async () => {
    render(page());
    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));
    const email = await screen.findByLabelText(/E-mail/);
    fireEvent.change(email, { target: { value: "sem-arroba" } });
    fireEvent.click(screen.getByRole("button", { name: /Próximo/ }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.queryByRole("button", { name: /Salvar alterações/ }),
    ).toBeNull();
    expect(mocks.updateBusiness).not.toHaveBeenCalled();
  });
});
