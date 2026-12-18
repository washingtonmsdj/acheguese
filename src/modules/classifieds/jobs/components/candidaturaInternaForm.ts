/**
 * Juiz puro do formulário de candidatura interna (onda 289B, D4 da 275).
 *
 * Antes o clique em "candidatar-se" disparava o insert vazio: mensagem
 * nunca era pedida, curriculo_url nunca era passado e não havia
 * consentimento de compartilhamento com a empresa. Este módulo decide,
 * sem React, se o formulário pode virar candidatura:
 * - consentimento explícito é obrigatório (fail-closed);
 * - mensagem/currículo opcionais, validados pelo SSOT do core
 *   (mesmos asserts que o VagasService aplica na escrita);
 * - campo só com espaços = ausente (undefined), nunca string vazia.
 */
import {
  assertValidVagaCurriculoUrl,
  assertValidVagaOptionalText,
  VAGA_MENSAGEM_MAX_LENGTH,
} from "@/core/classifieds/jobs/services/vagaQuantityExpiry";

export interface CandidaturaInternaFormInput {
  mensagem: string;
  curriculoUrl: string;
  consentimento: boolean;
}

export interface CandidaturaInternaPayload {
  mensagem?: string;
  curriculoUrl?: string;
}

export type CandidaturaInternaFormResult =
  | { ok: true; payload: CandidaturaInternaPayload }
  | { ok: false; erro: string };

export { VAGA_MENSAGEM_MAX_LENGTH };

export function validateCandidaturaInternaForm(
  input: CandidaturaInternaFormInput,
): CandidaturaInternaFormResult {
  if (!input.consentimento) {
    return {
      ok: false,
      erro: "Confirme o compartilhamento dos seus dados com a empresa para enviar a candidatura.",
    };
  }

  const mensagem = input.mensagem.trim();
  const curriculoUrl = input.curriculoUrl.trim();

  try {
    assertValidVagaOptionalText(
      mensagem || undefined,
      "A mensagem da candidatura",
      VAGA_MENSAGEM_MAX_LENGTH,
    );
    assertValidVagaCurriculoUrl(curriculoUrl || undefined);
  } catch (error) {
    return {
      ok: false,
      erro:
        error instanceof Error
          ? error.message
          : "Dados da candidatura inválidos.",
    };
  }

  return {
    ok: true,
    payload: {
      ...(mensagem ? { mensagem } : {}),
      ...(curriculoUrl ? { curriculoUrl } : {}),
    },
  };
}
