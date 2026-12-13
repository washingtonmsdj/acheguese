import { describe, expect, it } from "vitest";

// Admin onda 7: a fila de Qualidade de Dados (AdminDataQuality)
// truncava em silencio. A RPC list_business_profile_correction_queue
// (migration 20260906091527) limitava a resposta a no maximo 50 linhas
// e nao devolvia total; a onda 7 expos o teto como constante unica e
// a pagina passou a avisar o truncamento.
// Admin onda 8 supersede a deteccao de truncamento: a RPC foi ampliada
// (migration 20261212540000) com p_offset e total_count, o servico
// devolve a pagina completa (itens + total + totalPages) e a pagina
// pagina de verdade com AdminPagination. O contrato novo vive em
// BusinessProfileCorrectionQueueOnda8.spec.ts; aqui fica so a trava
// historica do teto de pagina que continua valendo.

import { BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT } from "../BusinessProfileCorrectionService";

describe("fila de correcoes — teto de pagina (onda 7, mantido na onda 8)", () => {
  it("a constante do teto de pagina e 50, o teto real da RPC", () => {
    expect(BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT).toBe(50);
  });
});
