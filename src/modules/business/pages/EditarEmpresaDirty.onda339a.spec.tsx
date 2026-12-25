import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: null as unknown, updateBusiness: vi.fn() }));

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
  useBusinessEdit: () => ({ updateBusiness: mocks.updateBusiness, isLoading: false }),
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
vi.mock("@/modules/business/components/edit/BasicInfoStep", () => ({
  BasicInfoStep: (props: {
    name: string;
    onNameChange: (value: string) => void;
    onNext: () => void;
  }) => (
    <div>
      <input
        aria-label="Nome"
        value={props.name}
        onChange={(event) => props.onNameChange(event.target.value)}
      />
      <button type="button" onClick={props.onNext}>avançar-1</button>
    </div>
  ),
}));
vi.mock("@/modules/business/components/edit/ContactStep", () => ({
  ContactStep: (props: {
    phone: string;
    onPhoneChange: (value: string) => void;
    onNext: () => void;
  }) => (
    <div>
      <input
        aria-label="Telefone"
        value={props.phone}
        onChange={(event) => props.onPhoneChange(event.target.value)}
      />
      <button type="button" onClick={props.onNext}>avançar-2</button>
    </div>
  ),
}));
vi.mock("@/modules/business/components/edit/ExtrasStep", () => ({
  ExtrasStep: (props: {
    website: string;
    onWebsiteChange: (value: string) => void;
    onSave: () => void;
  }) => (
    <div>
      <input
        aria-label="Site"
        value={props.website}
        onChange={(event) => props.onWebsiteChange(event.target.value)}
      />
      <button type="button" onClick={props.onSave}>salvar</button>
    </div>
  ),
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

function business(overrides: Record<string, unknown> = {}) {
  return {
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
    ...overrides,
  };
}

function setContext(biz: ReturnType<typeof business>) {
  mocks.context = { businessId: "biz-1", business: biz };
}

describe("EditarEmpresaPage — edição em andamento sobrevive a refetch (onda 339A)", () => {
  beforeEach(() => {
    mocks.updateBusiness.mockReset();
    mocks.updateBusiness.mockResolvedValue({});
    setContext(business());
  });

  it("editar nome/telefone/site marca dirty e o refetch da mesma empresa não apaga", async () => {
    const { rerender } = render(page());
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Padaria Nova" },
    });
    fireEvent.click(screen.getByText("avançar-1"));
    const phone = await screen.findByLabelText("Telefone");
    fireEvent.change(phone, { target: { value: "71888888888" } });
    fireEvent.click(screen.getByText("avançar-2"));
    const website = await screen.findByLabelText("Site");
    fireEvent.change(website, {
      target: { value: "https://padaria.example" },
    });

    // Refetch da MESMA empresa (objeto novo, valores antigos do servidor).
    setContext(business());
    rerender(page());

    expect(screen.getByLabelText("Site")).toHaveValue(
      "https://padaria.example",
    );
    fireEvent.click(screen.getByText("salvar"));
    await vi.waitFor(() => expect(mocks.updateBusiness).toHaveBeenCalled());
    expect(mocks.updateBusiness.mock.calls[0][0].data).toMatchObject({
      name: "Padaria Nova",
      phone: "71888888888",
    });
  });

  it("sem edição, o refetch da mesma empresa atualiza o formulário", () => {
    const { rerender } = render(page());
    expect(screen.getByLabelText("Nome")).toHaveValue("Padaria Central");

    setContext(business({ name: "Padaria Renomeada" }));
    rerender(page());

    expect(screen.getByLabelText("Nome")).toHaveValue("Padaria Renomeada");
  });
});
