import { describe, expect, it, vi } from "vitest";

// Onda 326B — códigos de erro da criação de alerta = contrato da RPC
// vigente `create_community_alert` (migration 20260713151000, última
// definição; 20260825234632 só troca o resolvedor de perfil).
// Antes o cliente declarava códigos que a RPC nunca devolve
// (phone_not_verified, account_too_new, location_must_be_district,
// blocked_content) e não conhecia os que ela devolve
// (verified_residence_required — o portão principal —,
// location_must_be_locality, invalid_title_length): a recusa caía no
// genérico "Erro ao criar alerta." do modal (e, com o parser da 299B,
// viraria internal_error).

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/core/community/services/CommunityRpcService", () => ({
  CommunityRpcService: { createAlert: vi.fn() },
}));

import { RPC_ERROR_MESSAGES } from "./useCreateAlert";

// Conjunto fechado devolvido pela RPC vigente.
const RPC_ERROR_CODES = [
  "not_authenticated",
  "profile_not_found",
  "location_id_required",
  "location_not_found",
  "location_must_be_locality",
  "verified_residence_required",
  "invalid_category",
  "invalid_title_length",
  "invalid_description_length",
  "rate_limit_exceeded",
  "duplicate_alert",
  "internal_error",
] as const;

describe("RPC_ERROR_MESSAGES (onda 326B)", () => {
  it("cobre todos os códigos da RPC vigente", () => {
    // Integrado com a onda 20: legados sem produtor no repo
    // (phone_not_verified/account_too_new/blocked_content/
    // location_must_be_district) ficam até o #660 certificar a
    // definição aplicada da RPC — removê-los antes faria uma recusa
    // da versão aplicada cair no genérico.
    for (const code of RPC_ERROR_CODES) {
      expect(RPC_ERROR_MESSAGES).toHaveProperty(code);
    }
  });

  it("residência não verificada tem mensagem acionável, não genérica", () => {
    expect(RPC_ERROR_MESSAGES.verified_residence_required).toMatch(
      /residência/i,
    );
  });

  it("localidade e título têm mensagem própria", () => {
    expect(RPC_ERROR_MESSAGES.location_must_be_locality).toMatch(/bairro/i);
    expect(RPC_ERROR_MESSAGES.invalid_title_length).toMatch(/título/i);
  });
});
