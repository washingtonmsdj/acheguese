import { beforeEach, describe, expect, it, vi } from "vitest";

import { resolveSalaryMode } from "../publicarVaga.shared";
import {
  validateBeforePublish,
  validateSalaryInputs,
  validateVagasQtdInput,
} from "../publicarVaga.validation";

const createVaga = vi.fn();

vi.mock("../../services/VagasService", () => ({
  VagasService: {
    createVaga: (...args: unknown[]) => createVaga(...args),
    generateSlug: () => "vaga-teste",
  },
}));

import { VagasPublishWorkflowService } from "../../services/VagasPublishWorkflowService";

const validInput = {
  titulo: "Atendente de loja",
  empresa: "Loja Teste",
  descricao: "Descricao completa da vaga de atendente.",
  categoria: "comercio",
  vagasQtd: "",
  salarioMin: "",
  salarioMax: "",
  ocultarSalario: false,
  contatoEmail: "contato@loja.test",
  contatoWhatsapp: "",
  contatoTelefone: "",
  linkExterno: "",
  isLoadingPermission: false,
  canPublish: true,
  permissionMessage: "",
  isAdmin: false,
  businessId: "business-1",
  activeProfileId: "profile-1",
  activeLocationId: "location-1",
};

describe("publicar vaga sem conversao silenciosa (onda 293B)", () => {
  beforeEach(() => {
    createVaga.mockReset();
    createVaga.mockResolvedValue({ id: "vaga-1" });
  });

  it("aceita ausencia honesta: sem salario e sem quantidade", () => {
    expect(validateBeforePublish(validInput)).toBeNull();
    expect(validateVagasQtdInput("")).toBeNull();
    expect(
      validateSalaryInputs({
        salarioMin: "",
        salarioMax: "",
        ocultarSalario: false,
      }),
    ).toBeNull();
  });

  it("categoria vazia bloqueia no passo info (nao grava 'outro')", () => {
    expect(validateBeforePublish({ ...validInput, categoria: "  " })).toEqual({
      message: "Selecione a categoria da vaga",
      step: "info",
    });
  });

  it.each(["0", "-2", "2.5", "abc"])(
    "quantidade presente invalida %s bloqueia (nao grava 1)",
    (vagasQtd) => {
      expect(validateVagasQtdInput(vagasQtd)).toContain("inteiro");
      expect(validateBeforePublish({ ...validInput, vagasQtd })?.step).toBe(
        "info",
      );
    },
  );

  it.each([
    [{ salarioMin: "0", salarioMax: "" }, "mínimo"],
    [{ salarioMin: "-1500", salarioMax: "" }, "mínimo"],
    [{ salarioMin: "", salarioMax: "abc" }, "máximo"],
    [{ salarioMin: "3000", salarioMax: "2000" }, "maior que o máximo"],
  ])("salario presente invalido %o bloqueia no passo salary", (salary, trecho) => {
    const error = validateBeforePublish({ ...validInput, ...salary });
    expect(error?.step).toBe("salary");
    expect(error?.message).toContain(trecho);
  });

  it("salario oculto ignora os campos (escolha explicita)", () => {
    expect(
      validateSalaryInputs({
        salarioMin: "3000",
        salarioMax: "2000",
        ocultarSalario: true,
      }),
    ).toBeNull();
  });

  it("resolveSalaryMode nao troca minimo/maximo em silencio", () => {
    expect(resolveSalaryMode(false, 300_000, 200_000)).toEqual({
      mode: "range",
      min: 300_000,
      max: 200_000,
    });
  });

  const workflowInput = (form: Record<string, unknown>) =>
    ({
      form: {
        titulo: "Atendente de loja",
        empresa: "Loja Teste",
        descricao: "Descricao completa da vaga de atendente.",
        categoria: "comercio",
        contrato: "CLT",
        modalidade: "presencial",
        nivel: "pleno",
        tags: [],
        beneficios: [],
        requisitos: [],
        contatoEmail: "contato@loja.test",
        contatoWhatsapp: "",
        contatoTelefone: "",
        linkExterno: "",
        vagasQtd: "",
        ocultarSalario: false,
        salarioMinCents: null,
        salarioMaxCents: null,
        salaryMode: "a_combinar",
        salaryText: "A combinar",
        urgente: false,
        ...form,
      },
      context: {
        activeProfileId: "profile-1",
        activeLocationId: "location-1",
        permission: {
          canPublish: true,
          isAdmin: false,
          message: "",
          businessId: "business-1",
        },
        actorUserId: "user-1",
      },
    }) as never;

  it.each([
    [{ categoria: "" }, "categoria"],
    [{ vagasQtd: "0" }, "Quantidade"],
    [{ vagasQtd: "2.5" }, "Quantidade"],
  ])("workflow recusa %o sem chamar createVaga", async (form, trecho) => {
    await expect(
      VagasPublishWorkflowService.publish(workflowInput(form)),
    ).rejects.toThrow(trecho);
    expect(createVaga).not.toHaveBeenCalled();
  });

  it("workflow grava categoria escolhida e quantidade ausente como 1", async () => {
    await VagasPublishWorkflowService.publish(workflowInput({}));
    expect(createVaga).toHaveBeenCalledWith(
      expect.objectContaining({ categoria: "comercio", vagasQuantidade: 1 }),
    );
  });

  it("workflow grava a quantidade digitada", async () => {
    await VagasPublishWorkflowService.publish(
      workflowInput({ vagasQtd: "3" }),
    );
    expect(createVaga).toHaveBeenCalledWith(
      expect.objectContaining({ vagasQuantidade: 3 }),
    );
  });
});
