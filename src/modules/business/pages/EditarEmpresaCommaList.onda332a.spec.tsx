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
vi.mock("@/modules/business/components/edit/BasicInfoStep", () => ({
  BasicInfoStep: ({ onNext }: { onNext: () => void }) => (
    <button type="button" onClick={onNext}>avançar-1</button>
  ),
}));
vi.mock("@/modules/business/components/edit/ContactStep", () => ({
  ContactStep: ({ onNext }: { onNext: () => void }) => (
    <button type="button" onClick={onNext}>avançar-2</button>
  ),
}));
// Passo controlado: prova o texto que a página entrega ao campo e o que
// ela faz com cada tecla, sem arrastar o layout do ExtrasStep.
vi.mock("@/modules/business/components/edit/ExtrasStep", () => ({
  ExtrasStep: (props: {
    especialidades: string;
    onEspecialidadesChange: (value: string) => void;
    facilidades: string;
    onFacilidadesChange: (value: string) => void;
    onSave: () => void;
  }) => (
    <div>
      <input
        aria-label="Especialidades"
        value={props.especialidades}
        onChange={(event) => props.onEspecialidadesChange(event.target.value)}
      />
      <input
        aria-label="Facilidades"
        value={props.facilidades}
        onChange={(event) => props.onFacilidadesChange(event.target.value)}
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

function business(id: string, especialidades: string[], facilidades: string[]) {
  return {
    profile_id: id,
    business_data_id: `data-${id}`,
    location_id: "loc-1",
    name: `Empresa ${id}`,
    description: "Descrição válida da empresa",
    category: "restaurante",
    phone: "71999999999",
    whatsapp: "",
    email: "",
    website: "",
    instagram: "",
    facebook: "",
    slug: `empresa-${id}`,
    logo_url: "",
    banner_url: "",
    business_address: "Rua A, 1",
    address: { street: "Rua A", number: "1" },
    formas_pagamento: [],
    especialidades,
    facilidades,
    modos_atendimento: ["presencial"],
    is_verified: false,
  };
}

async function openExtras() {
  fireEvent.click(await screen.findByText("avançar-1"));
  fireEvent.click(await screen.findByText("avançar-2"));
  return screen.findByLabelText("Especialidades");
}

describe("EditarEmpresaPage — listas separadas por vírgula (onda 332A)", () => {
  beforeEach(() => {
    mocks.updateBusiness.mockReset();
    mocks.updateBusiness.mockResolvedValue({});
    mocks.context = {
      businessId: "a",
      business: business("a", ["Pizza"], ["Wi-Fi"]),
      publicUrl: null,
    };
  });

  it("digitar a vírgula não a apaga: dá para acrescentar o segundo item", async () => {
    render(page());
    const input = (await openExtras()) as HTMLInputElement;
    expect(input.value).toBe("Pizza");

    fireEvent.change(input, { target: { value: "Pizza," } });
    expect(input.value).toBe("Pizza,");

    fireEvent.change(input, { target: { value: "Pizza, " } });
    expect(input.value).toBe("Pizza, ");

    fireEvent.change(input, { target: { value: "Pizza, Forno a lenha" } });
    expect(input.value).toBe("Pizza, Forno a lenha");

    fireEvent.click(screen.getByText("salvar"));
    await vi.waitFor(() => expect(mocks.updateBusiness).toHaveBeenCalled());
    const payload = mocks.updateBusiness.mock.calls[0][0];
    expect(payload.id).toBe("a");
    expect(payload.data.especialidades).toEqual(["Pizza", "Forno a lenha"]);
    expect(payload.data.facilidades).toEqual(["Wi-Fi"]);
  });

  it("rascunho de vírgula da empresa A não aparece na empresa B", async () => {
    const { rerender } = render(page());
    const input = (await openExtras()) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Pizza, " } });
    expect(input.value).toBe("Pizza, ");

    mocks.context = {
      businessId: "b",
      business: business("b", ["Sushi"], ["Estacionamento"]),
      publicUrl: null,
    };
    rerender(page());

    const inputB = (await screen.findByLabelText(
      "Especialidades",
    )) as HTMLInputElement;
    expect(inputB.value).toBe("Sushi");
    expect(
      (screen.getByLabelText("Facilidades") as HTMLInputElement).value,
    ).toBe("Estacionamento");
  });
});
