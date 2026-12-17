import { describe, expect, it } from "vitest";
import { BusinessIdentityPolicy } from "./BusinessIdentityPolicy";

/**
 * Onda 25 (Empresas B): historyTable era 'business_data' -- a tabela
 * principal declarada como tabela de historico, sem nenhum consumidor.
 * business_slug_history foi removida do schema (migration
 * 20260523120000) e BusinessIdentityAdapter nao grava historico
 * (recordChange no-op, getHistory []). Apontar a principal e bypass
 * latente: um writer generico de historico gravaria direto nela, fora
 * da autoridade de escrita de Empresas. Sem historico = null.
 */
describe("BusinessIdentityPolicy historyTable (onda 25)", () => {
  it("nao aponta a tabela principal como historico", () => {
    const policy = new BusinessIdentityPolicy();
    expect(policy.historyTable).toBeNull();
  });
});
