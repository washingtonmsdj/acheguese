import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const identity = vi.fn();
vi.mock("@/core/mobility/hooks", () => ({ useDriverProfileIdentity: () => identity() }));
vi.mock("@/core/mobility/components/driver", () => ({ DriverProfileLayout: () => <p>meus dados</p> }));
vi.mock("../pages/CriarMotoristaPage", () => ({
  default: ({ driverType }: { driverType: string }) => <p>formulário {driverType}</p>,
}));

import CadastroCondutorPage from "../pages/CadastroCondutorPage";

const base = { isRegistered: false, isLoading: false, error: null, refetch: vi.fn() };

describe("porta do cadastro de condutor", () => {
  afterEach(cleanup);

  it("quem não tem cadastro recebe o formulário do papel certo", () => {
    identity.mockReturnValue(base);
    render(<CadastroCondutorPage service="motoboy" />);
    expect(screen.getByText("formulário motoboy")).toBeInTheDocument();
  });

  it("quem já tem confere os dados", () => {
    identity.mockReturnValue({ ...base, isRegistered: true });
    render(<CadastroCondutorPage service="motorista" />);
    expect(screen.getByText("meus dados")).toBeInTheDocument();
  });

  it("falha de leitura não abre um segundo cadastro", () => {
    identity.mockReturnValue({ ...base, error: new Error("rede") });
    render(<CadastroCondutorPage service="motorista" />);
    expect(screen.queryByText(/formulário/)).toBeNull();
  });

  it("as fotos dos documentos seguem com o cadastro", () => {
    const page = readFileSync(
      resolve(process.cwd(), "src/modules/mobility/pages/CriarMotoristaPage.tsx"),
      "utf8",
    );
    expect(page).toContain("createDriver(enhancedInput, documents)");
    expect(page).not.toContain("está ativo");
  });
});
