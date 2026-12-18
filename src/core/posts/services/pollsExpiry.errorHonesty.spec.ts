import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: vi.fn(), from: vi.fn() },
}));

import { resolvePollExpiry } from "@/shared/utils/pollMath";
import { parsePollDto } from "./polls.queries";
import { PostError } from "../types";
import type { Json } from "@/integrations/supabase";

function dto(overrides: Record<string, Json | undefined> = {}): Json {
  return {
    id: "poll-1",
    post_id: "post-1",
    question: "Qual praca?",
    options: [],
    total_votes: 0,
    expires_at: null,
    created_at: "2026-12-01T12:00:00.000Z",
    updated_at: "2026-12-01T12:00:00.000Z",
    allow_multiple_choice: false,
    allow_comments: true,
    user_voted: false,
    user_vote_option_id: null,
    ...overrides,
  } as Json;
}

describe("parsePollDto: expires_at honesto (onda 300B comunidade1)", () => {
  it("sem prazo no servidor (null) continua sem prazo, nao nasce encerrada", () => {
    const poll = parsePollDto(dto({ expires_at: null }));

    expect(poll.expires_at).toBeNull();
    // O consumidor (usePollVote) deriva o encerramento daqui: sem prazo
    // declarado a enquete segue votavel, como o servidor permite.
    const expiry = resolvePollExpiry(poll.expires_at);
    expect(expiry.hasDeadline).toBe(false);
    expect(expiry.expired).toBe(false);
  });

  it("prazo declarado e preservado como veio", () => {
    const poll = parsePollDto(
      dto({ expires_at: "2027-01-01T00:00:00.000Z" }),
    );
    expect(poll.expires_at).toBe("2027-01-01T00:00:00.000Z");
  });

  it("data declarada invalida nao e mascarada: segue e encerra fail-closed", () => {
    const poll = parsePollDto(dto({ expires_at: "nao-e-data" }));
    expect(poll.expires_at).toBe("nao-e-data");
    expect(resolvePollExpiry(poll.expires_at).expired).toBe(true);
  });

  it.each([[42], [true], [{}], [[]]])(
    "expires_at de tipo invalido (%s) lanca em vez de inventar prazo",
    (value) => {
      expect(() => parsePollDto(dto({ expires_at: value as Json }))).toThrow(
        PostError,
      );
    },
  );

  it("expires_at ausente do DTO lanca (contrato quebrado, nao sem-prazo)", () => {
    const broken = dto();
    delete (broken as Record<string, unknown>).expires_at;
    expect(() => parsePollDto(broken)).toThrow(PostError);
  });
});
