import type { StepId } from "./publicarVaga.shared";

interface PrePublishInput {
  titulo: string;
  empresa: string;
  descricao: string;
  categoria: string;
  vagasQtd: string;
  salarioMin: string;
  salarioMax: string;
  ocultarSalario: boolean;
  contatoEmail: string;
  contatoWhatsapp: string;
  contatoTelefone: string;
  linkExterno: string;
  isLoadingPermission: boolean;
  canPublish: boolean;
  permissionMessage: string;
  isAdmin: boolean;
  businessId?: string;
  activeProfileId?: string;
  activeLocationId?: string;
}

interface ValidationError {
  message: string;
  step: StepId;
}

/**
 * Onda 293B: valor presente invalido nao vira outro valor em silencio.
 * Antes, salario 0/negativo/ilegivel sumia para "A combinar", minimo
 * maior que maximo gravava trocado (preview invertido != gravado),
 * quantidade 0/negativa/ilegivel gravava 1 e categoria vazia gravava
 * "outro" — tudo com toast de sucesso. Ausencia continua honesta:
 * salario vazio = a combinar, quantidade vazia = 1 vaga.
 */
export function validateVagasQtdInput(vagasQtd: string): string | null {
  const trimmed = vagasQtd.trim();
  if (!trimmed) return null;
  const numeric = Number(trimmed);
  if (!Number.isInteger(numeric) || numeric < 1) {
    return "Quantidade de vagas deve ser um número inteiro a partir de 1";
  }
  return null;
}

function parseSalaryInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number(trimmed.replace(",", "."));
}

export function validateSalaryInputs(input: {
  salarioMin: string;
  salarioMax: string;
  ocultarSalario: boolean;
}): string | null {
  if (input.ocultarSalario) return null;
  const min = parseSalaryInput(input.salarioMin);
  const max = parseSalaryInput(input.salarioMax);
  for (const [label, value] of [
    ["mínimo", min],
    ["máximo", max],
  ] as const) {
    if (value !== null && (!Number.isFinite(value) || value <= 0)) {
      return `Salário ${label} deve ser maior que zero`;
    }
  }
  if (min !== null && max !== null && min > max) {
    return "Salário mínimo não pode ser maior que o máximo";
  }
  return null;
}

export function validateBeforePublish(input: PrePublishInput): ValidationError | null {
  if (!input.titulo.trim() || !input.empresa.trim() || !input.descricao.trim()) {
    return { message: "Preencha todos os campos obrigatórios", step: "info" };
  }

  if (!input.categoria.trim()) {
    return { message: "Selecione a categoria da vaga", step: "info" };
  }

  const vagasQtdError = validateVagasQtdInput(input.vagasQtd);
  if (vagasQtdError) {
    return { message: vagasQtdError, step: "info" };
  }

  const salaryError = validateSalaryInputs(input);
  if (salaryError) {
    return { message: salaryError, step: "salary" };
  }

  if (
    !input.contatoEmail.trim() &&
    !input.contatoWhatsapp.trim() &&
    !input.contatoTelefone.trim() &&
    !input.linkExterno.trim()
  ) {
    return { message: "Informe ao menos um canal de contato", step: "contact" };
  }

  if (input.isLoadingPermission) {
    return { message: "Aguarde a validação das permissões para publicar.", step: "location" };
  }

  if (!input.canPublish) {
    return { message: input.permissionMessage, step: "location" };
  }

  if (!input.isAdmin && !input.businessId) {
    return { message: "Empresa vinculada não encontrada para publicação.", step: "location" };
  }

  if (!input.activeProfileId) {
    return { message: "Selecione um perfil ativo para publicar.", step: "location" };
  }

  if (!input.activeLocationId) {
    return { message: "Selecione um território ativo para publicar.", step: "location" };
  }

  return null;
}
