import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER = "11111111-1111-4111-8111-111111111111";
const ASSET = "22222222-2222-4222-8222-222222222222";
const LOGO_REF = `storage://media-assets/${OWNER}/business_logo/v1/${ASSET}.jpg`;
const BANNER_REF = `storage://media-assets/${OWNER}/business_banner/v1/${ASSET}.jpg`;

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  updateBusiness: vi.fn(),
  uploadImage: vi.fn(),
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
    mutateAsync: mocks.uploadImage,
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
// Passos controlados: expõem a prévia que a página entrega e disparam o
// upload, sem arrastar o layout dos passos reais.
vi.mock("@/modules/business/components/edit/BasicInfoStep", () => ({
  BasicInfoStep: (props: {
    logoPreview: string;
    onLogoChange: (event: unknown) => void;
    onNext: () => void;
  }) => (
    <div>
      <span data-testid="logo-preview">{props.logoPreview}</span>
      <button
        type="button"
        onClick={() =>
          props.onLogoChange({
            target: {
              files: [new File(["x"], "logo.jpg", { type: "image/jpeg" })],
            },
          })
        }
      >
        enviar-logo
      </button>
      <button type="button" onClick={props.onNext}>
        avançar-1
      </button>
    </div>
  ),
}));
vi.mock("@/modules/business/components/edit/ContactStep", () => ({
  ContactStep: ({ onNext }: { onNext: () => void }) => (
    <button type="button" onClick={onNext}>
      avançar-2
    </button>
  ),
}));
vi.mock("@/modules/business/components/edit/ExtrasStep", () => ({
  ExtrasStep: (props: { capaPreview: string; onSave: () => void }) => (
    <div>
      <span data-testid="capa-preview">{props.capaPreview}</span>
      <button type="button" onClick={props.onSave}>
        salvar
      </button>
    </div>
  ),
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const original = await importOriginal<typeof import("react-router-dom")>();
  return { ...original, useNavigate: () => vi.fn() };
});

import EditarEmpresaPage from "./EditarEmpresaPage";

function business(logoUrl: string, bannerUrl: string) {
  return {
    profile_id: "a",
    business_data_id: "data-a",
    location_id: "loc-1",
    name: "Empresa A",
    description: "Descrição válida da empresa",
    category: "restaurante",
    phone: "71999999999",
    whatsapp: "",
    email: "",
    website: "",
    instagram: "",
    facebook: "",
    slug: "empresa-a",
    logo_url: logoUrl,
    banner_url: bannerUrl,
    business_address: "Rua A, 1",
    address: { street: "Rua A", number: "1" },
    formas_pagamento: [],
    especialidades: [],
    facilidades: [],
    modos_atendimento: ["presencial"],
    is_verified: false,
  };
}

function asideImages(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLImageElement>(
      ".business-edit-preview img",
    ),
  ).map((img) => img.getAttribute("src"));
}

describe("EditarEmpresaPage — prévia de capa/logo (onda 334A)", () => {
  beforeEach(() => {
    mocks.updateBusiness.mockReset();
    mocks.updateBusiness.mockResolvedValue({});
    mocks.uploadImage.mockReset();
  });

  it("resolve referências storage:// canônicas em vez de usá-las cruas no img", async () => {
    mocks.context = {
      businessId: "a",
      business: business(LOGO_REF, BANNER_REF),
      publicUrl: null,
    };
    const { container } = render(<EditarEmpresaPage />);

    const logoPreview = await screen.findByTestId("logo-preview");
    await vi.waitFor(() =>
      expect(logoPreview.textContent).toContain(
        `/storage/v1/object/public/media-assets/${OWNER}/business_logo/v1/${ASSET}.jpg`,
      ),
    );
    expect(logoPreview.textContent).not.toContain("storage://");
    const srcs = asideImages(container);
    expect(srcs).toHaveLength(2);
    expect(srcs.join(" ")).toContain(
      `/storage/v1/object/public/media-assets/${OWNER}/business_banner/v1/${ASSET}.jpg`,
    );
    expect(srcs.join(" ")).not.toContain("storage://");
  });

  it("referência inválida é ausência declarada, não img quebrado nem presença", async () => {
    mocks.context = {
      businessId: "a",
      business: business("storage://media-assets/lixo", "nao-e-url"),
      publicUrl: null,
    };
    const { container } = render(<EditarEmpresaPage />);

    const logoPreview = await screen.findByTestId("logo-preview");
    await vi.waitFor(() => expect(logoPreview.textContent).toBe(""));
    expect(asideImages(container)).toHaveLength(0);

    fireEvent.click(screen.getByText("avançar-1"));
    fireEvent.click(await screen.findByText("avançar-2"));
    expect((await screen.findByTestId("capa-preview")).textContent).toBe("");
  });

  it("upload devolve referência canônica: prévia resolve e salvar grava a referência", async () => {
    mocks.context = {
      businessId: "a",
      business: business("", ""),
      publicUrl: null,
    };
    mocks.uploadImage.mockResolvedValue(LOGO_REF);
    render(<EditarEmpresaPage />);

    fireEvent.click(await screen.findByText("enviar-logo"));
    const logoPreview = await screen.findByTestId("logo-preview");
    await vi.waitFor(() =>
      expect(logoPreview.textContent).toContain(
        `/storage/v1/object/public/media-assets/${OWNER}/business_logo/v1/${ASSET}.jpg`,
      ),
    );

    fireEvent.click(screen.getByText("avançar-1"));
    fireEvent.click(await screen.findByText("avançar-2"));
    fireEvent.click(await screen.findByText("salvar"));
    await vi.waitFor(() => expect(mocks.updateBusiness).toHaveBeenCalled());
    const payload = mocks.updateBusiness.mock.calls[0][0];
    expect(payload.id).toBe("a");
    expect(payload.data.logo_url).toBe(LOGO_REF);
  });
});
