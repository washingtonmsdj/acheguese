import type { Database } from "@/integrations/supabase";
import {
  CLASSIFIED_STATUS,
  isClassifiedOwnerStatus,
  type ClassifiedOwnerStatus,
} from "../constants/statuses";
import type { CreateClassifiedInput, UpdateClassifiedInput } from "./types";

type ClassifiedInsert = Database["public"]["Tables"]["classifieds"]["Insert"];
type ClassifiedUpdate = Database["public"]["Tables"]["classifieds"]["Update"];

/**
 * Preco sujo nao grava: negativo/NaN/Infinity viraria anuncio com preco
 * impossivel e a leitura so neutralizava para null depois. Null segue
 * valido (doacao/sem preco); o resto tem que ser finito e >= 0.
 */
function assertValidPrice(price: number | null): number | null {
  if (price === null) return null;
  if (!Number.isFinite(price) || price < 0) {
    throw new Error("Preco do classificado e invalido.");
  }
  return price;
}

/**
 * Titulo/descricao/fotos/status (onda 31): o write-model e o portao
 * compartilhado de qualquer chamador, mas so o preco tinha juiz —
 * titulo/descricao crus, fotos cruas e status cru passavam do
 * servico direto pro banco. O banco nao declara os tetos (title
 * TEXT NOT NULL sem CHECK, description TEXT, photos JSONB sem
 * CHECK na criacao em 20260418050000): quem declara o contrato e o
 * proprio modulo — CLASSIFIED_FORM_LIMITS do formulario de
 * publicacao (titulo 100, descricao 2000, fotos 10). Os minimos de
 * UX do formulario de criacao (titulo 5, descricao 10) NAO sao o
 * contrato compartilhado: o formulario de edicao so exige texto
 * nao-vazio, entao o portao adota a intersecao (nao-vazio apos o
 * trim + tetos declarados) e grava o texto aparado.
 * Status da edicao: o tipo UpdateClassifiedInput so admite
 * active/inactive/sold — fora disso morria no enum do banco com
 * erro cru; aqui recusa em PT. Condicao fica FORA do portao por
 * divida declarada: o app escreve em dois vocabularios (o
 * formulario de criacao manda novo/seminovo/usado, o de edicao
 * manda texto livre) e a linhagem declara o enum item_condition
 * (new/like_new/good/fair/poor) — mapear um pro outro inventaria
 * semantica e julgar por um so quebraria o chamador vivo do outro.
 * Categoria idem: texto livre no banco e no app, sem conjunto
 * fechado declarado (categorias vivem na tabela
 * classified_categories, ligadas por category_id).
 */
export const CLASSIFIED_TITLE_MAX_LENGTH = 100;
export const CLASSIFIED_DESCRIPTION_MAX_LENGTH = 2000;
export const CLASSIFIED_PHOTOS_MAX_COUNT = 10;

/**
 * Criacao (onda 286B): a etapa Visibilidade promete "Desative para
 * salvar como rascunho", mas o insert forcava ACTIVE e a escolha do
 * vendedor era descartada em silencio — anuncio nascia publico com
 * toast de sucesso. O portao aceita so active/inactive na criacao
 * (sold/pending/rejected sao transicoes posteriores); ausente segue
 * active para os chamadores que nao declaram visibilidade.
 */
const CLASSIFIED_CREATE_STATUSES = [
  CLASSIFIED_STATUS.ACTIVE,
  CLASSIFIED_STATUS.INACTIVE,
] as const;

export function assertValidClassifiedCreateStatus(
  value: unknown,
): (typeof CLASSIFIED_CREATE_STATUSES)[number] {
  if (
    !CLASSIFIED_CREATE_STATUSES.includes(
      value as (typeof CLASSIFIED_CREATE_STATUSES)[number],
    )
  ) {
    throw new Error("O status do classificado e invalido.");
  }
  return value as (typeof CLASSIFIED_CREATE_STATUSES)[number];
}

export function assertValidClassifiedTitle(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("O titulo do classificado e invalido.");
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > CLASSIFIED_TITLE_MAX_LENGTH
  ) {
    throw new Error(
      `O titulo do classificado precisa ter entre 1 e ${CLASSIFIED_TITLE_MAX_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

export function assertValidClassifiedDescription(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("A descricao do classificado e invalida.");
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > CLASSIFIED_DESCRIPTION_MAX_LENGTH
  ) {
    throw new Error(
      `A descricao do classificado precisa ter entre 1 e ${CLASSIFIED_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

export function sanitizeClassifiedPhotos(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const photos: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    photos.push(trimmed);
  }
  return photos;
}

export function assertValidClassifiedPhotos(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("As fotos do classificado sao invalidas.");
  }
  for (const item of value) {
    if (typeof item !== "string") {
      throw new Error("As fotos do classificado sao invalidas.");
    }
  }
  const photos = sanitizeClassifiedPhotos(value);
  if (photos.length > CLASSIFIED_PHOTOS_MAX_COUNT) {
    throw new Error(
      `O classificado pode ter no maximo ${CLASSIFIED_PHOTOS_MAX_COUNT} fotos.`,
    );
  }
  return photos;
}

export function assertValidClassifiedUpdateStatus(
  value: unknown,
): ClassifiedOwnerStatus {
  if (!isClassifiedOwnerStatus(value)) {
    throw new Error("O status do classificado e invalido.");
  }
  return value;
}


export function toClassifiedInsert(
  userId: string,
  input: CreateClassifiedInput,
  slug: string,
): ClassifiedInsert {
  return {
    title: assertValidClassifiedTitle(input.title),
    description: assertValidClassifiedDescription(input.description),
    price: assertValidPrice(input.price),
    category: input.category,
    condition: input.condition,
    photos: assertValidClassifiedPhotos(input.photos),
    location_id: input.location_id,
    category_id: input.category_id,
    subcategory_id: input.subcategory_id,
    slug,
    seller_id: userId,
    status:
      input.status === undefined
        ? CLASSIFIED_STATUS.ACTIVE
        : assertValidClassifiedCreateStatus(input.status),
  };
}

export function toClassifiedUpdate(
  input: UpdateClassifiedInput,
): ClassifiedUpdate {
  const update: ClassifiedUpdate = {};

  if (input.title !== undefined)
    update.title = assertValidClassifiedTitle(input.title);
  if (input.description !== undefined)
    update.description = assertValidClassifiedDescription(input.description);
  if (input.price !== undefined) update.price = assertValidPrice(input.price);
  if (input.category !== undefined) update.category = input.category;
  if (input.condition !== undefined) update.condition = input.condition;
  if (input.photos !== undefined)
    update.photos = assertValidClassifiedPhotos(input.photos);
  if (input.location_id !== undefined) update.location_id = input.location_id;
  if (input.category_id !== undefined) update.category_id = input.category_id;
  if (input.subcategory_id !== undefined)
    update.subcategory_id = input.subcategory_id;
  if (input.status !== undefined)
    update.status = assertValidClassifiedUpdateStatus(input.status);

  return update;
}
