import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 298B — resultado da RPC create_community_issue julgado no serviço.
//
// A RPC devolve jsonb {success:true, issue_id} ou {error:<codigo>}
// (20260713133000). O serviço fazia cast cego do data: {success:true}
// sem issue_id virava toast "Problema registrado com sucesso" sem
// prova de persistência, e {} / erro fora do conjunto caía no ramo
// silencioso do CreateIssueModal (nem sucesso nem erro — clique morto).

let rpcResult: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    rpc: () => Promise.resolve(rpcResult),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityIssueService } from "./CommunityIssueService";
import type { CreateIssuePayload } from "../domain/types";

const PAYLOAD: CreateIssuePayload = {
  category: "buraco_via",
  title: "Buraco grande na via principal",
  description: "Buraco profundo ocupando meia pista da via.",
  location_id: "55555555-5555-4555-8555-555555555555",
  priority: "media",
};

describe("CommunityIssueService.createIssue — resultado da RPC validado", () => {
  beforeEach(() => {
    rpcResult = { data: null, error: null };
  });

  it("sucesso com issue_id passa intacto", async () => {
    rpcResult = {
      data: { success: true, issue_id: "issue-1", location_id: "loc-1" },
      error: null,
    };
    await expect(communityIssueService.createIssue(PAYLOAD)).resolves.toEqual({
      success: true,
      issue_id: "issue-1",
    });
  });

  it("erro conhecido da RPC passa intacto", async () => {
    rpcResult = { data: { error: "duplicate_issue" }, error: null };
    await expect(communityIssueService.createIssue(PAYLOAD)).resolves.toEqual({
      error: "duplicate_issue",
    });
  });

  it("success:true sem issue_id não é sucesso (sem prova de persistência)", async () => {
    rpcResult = { data: { success: true }, error: null };
    const result = await communityIssueService.createIssue(PAYLOAD);
    expect(result.success).not.toBe(true);
    expect(result.error).toBe("internal_error");
  });

  it("resposta vazia {} vira erro visível, não silêncio", async () => {
    rpcResult = { data: {}, error: null };
    const result = await communityIssueService.createIssue(PAYLOAD);
    expect(result.success).not.toBe(true);
    expect(result.error).toBe("internal_error");
  });

  it("código de erro fora do conjunto fechado vira internal_error", async () => {
    rpcResult = { data: { error: "codigo_inventado" }, error: null };
    const result = await communityIssueService.createIssue(PAYLOAD);
    expect(result.error).toBe("internal_error");
  });

  it("data null vira internal_error", async () => {
    rpcResult = { data: null, error: null };
    const result = await communityIssueService.createIssue(PAYLOAD);
    expect(result.error).toBe("internal_error");
  });
});
