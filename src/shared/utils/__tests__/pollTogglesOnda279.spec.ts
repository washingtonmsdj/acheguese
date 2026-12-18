import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { pollCommentsAllowed, resolvePollVoteGate } from "../pollMath";

/**
 * Onda 279: toggles de enquete sem efeito no cliente.
 * allow_multiple_choice era suportado pelo servidor, mas usePollVote
 * bloqueava qualquer segundo voto; allow_comments não tinha consumidor
 * nenhum. O gate puro é a SSOT da decisão; a fiação é conferida abaixo.
 */
describe("resolvePollVoteGate (onda 279)", () => {
  const base = { expired: false, isVoting: false };

  it("múltipla escolha libera votar em opção distinta após o 1º voto", () => {
    expect(
      resolvePollVoteGate({
        ...base,
        allowMultipleChoice: true,
        selectedOptionIds: ["a"],
        optionId: "b",
      }),
    ).toEqual({ allowed: true });
  });

  it("múltipla escolha não repete voto na mesma opção", () => {
    expect(
      resolvePollVoteGate({
        ...base,
        allowMultipleChoice: true,
        selectedOptionIds: ["a"],
        optionId: "a",
      }),
    ).toEqual({ allowed: false, reason: "already_voted_option" });
  });

  it("escolha única mantém um voto por perfil", () => {
    expect(
      resolvePollVoteGate({
        ...base,
        allowMultipleChoice: false,
        selectedOptionIds: ["a"],
        optionId: "b",
      }),
    ).toEqual({ allowed: false, reason: "already_voted_single_choice" });
    expect(
      resolvePollVoteGate({
        ...base,
        allowMultipleChoice: false,
        selectedOptionIds: [],
        optionId: "b",
      }),
    ).toEqual({ allowed: true });
  });

  it("encerrada e voto em andamento bloqueiam qualquer opção", () => {
    expect(
      resolvePollVoteGate({
        allowMultipleChoice: true,
        selectedOptionIds: [],
        optionId: "a",
        expired: true,
        isVoting: false,
      }),
    ).toEqual({ allowed: false, reason: "expired" });
    expect(
      resolvePollVoteGate({
        allowMultipleChoice: true,
        selectedOptionIds: [],
        optionId: "a",
        expired: false,
        isVoting: true,
      }),
    ).toEqual({ allowed: false, reason: "voting_in_progress" });
  });
});

describe("pollCommentsAllowed (onda 279)", () => {
  it("allow_comments=false fecha; true e post sem enquete abrem", () => {
    expect(pollCommentsAllowed({ allow_comments: false })).toBe(false);
    expect(pollCommentsAllowed({ allow_comments: true })).toBe(true);
    expect(pollCommentsAllowed(null)).toBe(true);
    expect(pollCommentsAllowed(undefined)).toBe(true);
  });
});

describe("fiação dos toggles (onda 279)", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("flags atravessam tipo de UI, view e mapeamento do detalhe", () => {
    expect(read("src/shared/types/poll.ts")).toContain(
      "allow_multiple_choice: boolean;",
    );
    expect(read("src/shared/types/poll.ts")).toContain(
      "allow_comments: boolean;",
    );
    expect(read("src/core/posts/views/CommunityPostView.ts")).toContain(
      "allow_multiple_choice: boolean;",
    );
    const usePostById = read("src/core/community-feed/hooks/usePostById.ts");
    expect(usePostById).toContain(
      "allow_multiple_choice: pollData.allow_multiple_choice",
    );
    expect(usePostById).toContain("allow_comments: pollData.allow_comments");
  });

  it("usePollVote decide pelo gate e expõe opções selecionadas", () => {
    const hook = read("src/core/community-feed/hooks/usePollVote.ts");
    expect(hook).toContain("resolvePollVoteGate({");
    expect(hook).toContain("selectedOptionIds: state.selectedOptionIds");
    expect(hook).not.toContain("if (state.hasVoted || state.isVoting)");
  });

  it("PollCard mantém opções não votadas votáveis na múltipla escolha", () => {
    const card = read("src/core/community-feed/components/PollCard.tsx");
    expect(card).toContain("canVoteOption(option.id)");
    expect(card).toContain("selectedOptionIds.includes(option.id)");
    expect(card).toContain("Múltipla escolha");
  });

  it("painel de comentários bloqueia quando allow_comments=false", () => {
    const panel = read(
      "src/core/community-feed/components/comments/PostCommentsPanel.tsx",
    );
    expect(panel).toContain("pollCommentsAllowed(pollGateQuery.data)");
    expect(panel).toContain("effectiveCanComment");
    expect(panel).toContain(
      "Comentários desativados pelo autor desta enquete.",
    );
  });
});
