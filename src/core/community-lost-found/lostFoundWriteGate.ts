/**
 * lostFoundWriteGate — portão de escrita de achados e perdidos (onda 22)
 *
 * Juiz único do que LostFoundService grava em lost_found_posts /
 * lost_found_comments. Os números e conjuntos não são inventados — são a
 * interseção dos contratos que o próprio sistema já declara:
 * - formulário (lostfound.schema + NovoAchadoPerdidoPage): título 3–150,
 *   descrição até 1000, tipo perdido/encontrado (mapeado pra "achado"
 *   antes do serviço), categoria só CATEGORIAS_LOSTFOUND, location_id
 *   UUID, data no formato yyyy-MM-dd;
 * - detalhe (AchadoPerdidoDetailPage): comentário com slice(0, 500);
 * - banco (20260419100000): título 3–200, descrição 10–5000 NOT NULL,
 *   comentário 1–1000;
 * - trigger de hardening (20260713130000): no máximo 4 imagens por post.
 *
 * Divergências declaradas (sem toque, decisão de produto/dados):
 * - a descrição é "opcional" no formulário, mas o banco exige 10–5000:
 *   o fluxo sem descrição já falhava no banco em silêncio (insert
 *   recusado, retorno null); o portão julga 10–1000 e o erro vira PT
 *   explícito antes do insert. Alinhar formulário × banco é decisão
 *   registrada, não correção desta onda.
 * - o CHECK de categoria do banco (documento/eletrônico/chave/roupa/
 *   acessório…) diverge do conjunto do app (CATEGORIAS_LOSTFOUND:
 *   documentos/chaves/celular/objetos…): o portão julga pelo conjunto
 *   do app, que é o que o seletor oferece e os filtros casam; fechar a
 *   divergência muda dado público e é decisão do dono.
 */

import { CATEGORIAS_LOSTFOUND } from "@/shared/validation/schemas/lostfound.schema";
import { isValidUUID } from "@/shared/utils/validation";

export const LOST_FOUND_TITLE_MIN_LENGTH = 3;
export const LOST_FOUND_TITLE_MAX_LENGTH = 150;
export const LOST_FOUND_DESCRIPTION_MIN_LENGTH = 10;
export const LOST_FOUND_DESCRIPTION_MAX_LENGTH = 1000;
export const LOST_FOUND_COMMENT_MAX_LENGTH = 500;
export const LOST_FOUND_IMAGES_MAX = 4;

const LOST_FOUND_CATEGORY_SET: ReadonlySet<string> = new Set(
  CATEGORIAS_LOSTFOUND,
);

export function assertValidLostFoundTipo(raw: unknown): "perdido" | "achado" {
  if (raw !== "perdido" && raw !== "achado") {
    throw new Error("Tipo do achado/perdido inválido.");
  }
  return raw;
}

export function assertValidLostFoundTitle(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Título do achado/perdido inválido.");
  }
  const title = raw.trim();
  if (title.length < LOST_FOUND_TITLE_MIN_LENGTH) {
    throw new Error(
      `Título do achado/perdido deve ter no mínimo ${LOST_FOUND_TITLE_MIN_LENGTH} caracteres.`,
    );
  }
  if (title.length > LOST_FOUND_TITLE_MAX_LENGTH) {
    throw new Error(
      `Título do achado/perdido deve ter no máximo ${LOST_FOUND_TITLE_MAX_LENGTH} caracteres.`,
    );
  }
  return title;
}

export function assertValidLostFoundDescription(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Descrição do achado/perdido inválida.");
  }
  const description = raw.trim();
  if (description.length < LOST_FOUND_DESCRIPTION_MIN_LENGTH) {
    throw new Error(
      `Descrição do achado/perdido deve ter no mínimo ${LOST_FOUND_DESCRIPTION_MIN_LENGTH} caracteres.`,
    );
  }
  if (description.length > LOST_FOUND_DESCRIPTION_MAX_LENGTH) {
    throw new Error(
      `Descrição do achado/perdido deve ter no máximo ${LOST_FOUND_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }
  return description;
}

export function assertValidLostFoundCategory(raw: unknown): string {
  if (typeof raw !== "string" || !LOST_FOUND_CATEGORY_SET.has(raw)) {
    throw new Error("Categoria do achado/perdido inválida.");
  }
  return raw;
}

export function sanitizeLostFoundLocal(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== "string") {
    throw new Error("Local do achado/perdido inválido.");
  }
  const local = raw.trim();
  return local.length > 0 ? local : undefined;
}

export function sanitizeLostFoundDate(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new Error("Data do achado/perdido inválida.");
  }
  const parsed = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new Error("Data do achado/perdido inválida.");
  }
  // O calendário do formulário desabilita dias futuros (o ocorrido já
  // aconteceu); o portão julga o mesmo contrato para quem chama o
  // serviço direto. Comparação lexicográfica yyyy-mm-dd contra hoje
  // (UTC) — no Brasil (UTC-2 a UTC-5) a data local nunca passa da UTC.
  if (raw > new Date().toISOString().slice(0, 10)) {
    throw new Error("Data do achado/perdido inválida.");
  }
  return raw;
}

export function sanitizeLostFoundImages(
  raw: unknown,
): string[] | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error("Imagens do achado/perdido inválidas.");
  }
  if (raw.length > LOST_FOUND_IMAGES_MAX) {
    throw new Error(
      `Achado/perdido deve ter no máximo ${LOST_FOUND_IMAGES_MAX} imagens.`,
    );
  }
  for (const item of raw) {
    if (typeof item !== "string" || item.trim().length === 0) {
      throw new Error("Imagens do achado/perdido inválidas.");
    }
  }
  return raw as string[];
}

export function sanitizeLostFoundLocationId(
  raw: unknown,
): string | null | undefined {
  if (raw === null || raw === undefined) return raw as null | undefined;
  if (typeof raw !== "string" || !isValidUUID(raw)) {
    throw new Error("Território do achado/perdido inválido.");
  }
  return raw;
}

export function assertValidLostFoundPostId(raw: unknown): string {
  if (typeof raw !== "string" || !isValidUUID(raw)) {
    throw new Error("Publicação do comentário é obrigatória.");
  }
  return raw;
}

export function assertValidLostFoundCommentContent(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Texto do comentário inválido.");
  }
  const content = raw.trim();
  if (content.length === 0) {
    throw new Error("Texto do comentário é obrigatório.");
  }
  if (content.length > LOST_FOUND_COMMENT_MAX_LENGTH) {
    throw new Error(
      `Texto do comentário deve ter no máximo ${LOST_FOUND_COMMENT_MAX_LENGTH} caracteres.`,
    );
  }
  return content;
}
