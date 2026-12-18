/**
 * Modelo puro do formulário de grupo territorial (admin).
 *
 * SSOT da validação/payload: limpar a descrição na edição grava `null`
 * (undefined = "não mexer" no serviço, então a descrição antiga
 * sobrevivia com toast de sucesso); slug precisa ser canônico
 * ("---"/"-abc-"/"a--b" passavam pelo trim); bairros duplicados são
 * deduplicados antes do ack.
 */

export interface TerritorialGroupFormInput {
  name: string;
  slug: string;
  description: string;
  anchorCityId: string;
  selectedDistricts: string[];
  mode: "create" | "update";
}

export interface TerritorialGroupFormPayload {
  name: string;
  slug: string;
  /** create: undefined quando vazia; update: null limpa de verdade. */
  description: string | null | undefined;
  anchor_city_id: string;
  member_location_ids: string[];
}

// Campos opcionais nos dois ramos: com `strict: false` o TS nao estreita
// a union pelo discriminante, e `parsed.reason`/`parsed.payload` precisam
// existir no tipo (o ramo errado fica `undefined`, nunca inventado).
export type TerritorialGroupFormParse =
  | { ok: true; payload: TerritorialGroupFormPayload; reason?: undefined }
  | { ok: false; reason: string; payload?: undefined };

// Slug canonico sem regex de quantificador aninhado (lint de seguranca):
// segmentos [a-z0-9]+ separados por hifen simples, sem vazio nas pontas.
function isCanonicalSlug(slug: string): boolean {
  return slug
    .split("-")
    .every(
      (part) =>
        part.length > 0 &&
        [...part].every(
          (char) =>
            (char >= "a" && char <= "z") || (char >= "0" && char <= "9"),
        ),
    );
}

export function parseTerritorialGroupForm(
  input: TerritorialGroupFormInput,
): TerritorialGroupFormParse {
  const name = input.name.trim();
  if (!name) return { ok: false, reason: "Nome e obrigatorio" };

  const slug = input.slug.trim();
  if (!slug) return { ok: false, reason: "Slug e obrigatorio" };
  if (!isCanonicalSlug(slug)) {
    return {
      ok: false,
      reason: "Slug invalido: use letras minusculas, numeros e hifens simples entre palavras",
    };
  }

  if (!input.anchorCityId) {
    return { ok: false, reason: "Cidade ancora e obrigatoria" };
  }

  const memberIds = [...new Set(input.selectedDistricts.filter(Boolean))];
  if (memberIds.length === 0) {
    return { ok: false, reason: "Selecione pelo menos um bairro" };
  }

  const description = input.description.trim();
  return {
    ok: true,
    payload: {
      name,
      slug,
      description: description
        ? description
        : input.mode === "update"
          ? null
          : undefined,
      anchor_city_id: input.anchorCityId,
      member_location_ids: memberIds,
    },
  };
}

/**
 * Toggle de status só conhece os dois estados do contrato
 * (EntityStatus ACTIVE/INACTIVE). Status desconhecido/pendente não
 * pode virar "ativar" por eliminação.
 */
export function resolveTerritorialGroupToggle(
  currentStatus: string,
): "activate" | "deactivate" | null {
  if (currentStatus === "active") return "deactivate";
  if (currentStatus === "inactive") return "activate";
  return null;
}

/** Dados já confirmados pelo servidor; só os bairros falharam. */
export class TerritorialGroupMembersUpdateError extends Error {
  readonly dataSaved = true;
  constructor(cause: unknown) {
    super(
      cause instanceof Error
        ? cause.message
        : "Erro ao atualizar os bairros do grupo",
    );
    this.name = "TerritorialGroupMembersUpdateError";
  }
}

/**
 * Edição em duas escritas: sucesso só com os dois acks. Se os dados
 * confirmam e os bairros falham, o erro é marcado como parcial para a
 * UI invalidar a leitura e dizer exatamente o que foi salvo.
 */
export async function runTerritorialGroupUpdate(steps: {
  updateData: () => Promise<unknown>;
  replaceMembers: () => Promise<unknown>;
}): Promise<void> {
  await steps.updateData();
  try {
    await steps.replaceMembers();
  } catch (error) {
    throw new TerritorialGroupMembersUpdateError(error);
  }
}
