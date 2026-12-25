/**
 * Onda 331B — enquete de múltipla escolha aceita mais de um voto.
 *
 * O composer oferece "Múltipla escolha: Sim" e o servidor
 * (cast_community_poll_vote) só recusa segundo voto quando
 * allow_multiple_choice é falso, mas o cliente bloqueava qualquer voto
 * após o primeiro ("Você já votou") e o tipo de UI nem carregava a flag.
 */
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PostsFacade } from "@/core/posts/services";
import type { Poll } from "@/shared/types/poll";
import { usePollVote } from "./usePollVote";

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn().mockResolvedValue({ id: "profile-1" }),
  },
}));

vi.mock("@/core/posts/services", () => ({
  PostsFacade: { polls: { votePoll: vi.fn() } },
}));

const votePoll = vi.mocked(PostsFacade.polls.votePoll);

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function makePoll(overrides: Partial<Poll> = {}): Poll {
  return {
    id: "poll-1",
    question: "Quais melhorias o bairro precisa?",
    options: [
      { id: "opt-a", text: "Iluminação", votes: 1, percentage: 50 },
      { id: "opt-b", text: "Asfalto", votes: 1, percentage: 50 },
      { id: "opt-c", text: "Praça", votes: 0, percentage: 0 },
    ],
    total_votes: 2,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    user_voted: false,
    allow_multiple_choice: true,
    ...overrides,
  };
}

function serverResult(votes: [number, number, number]) {
  return {
    options: [
      { id: "opt-a", text: "Iluminação", votes: votes[0] },
      { id: "opt-b", text: "Asfalto", votes: votes[1] },
      { id: "opt-c", text: "Praça", votes: votes[2] },
    ],
    total_votes: votes[0] + votes[1] + votes[2],
  } as never;
}

describe("usePollVote — múltipla escolha (onda 331B)", () => {
  beforeEach(() => votePoll.mockReset());

  it("vota em duas opções distintas e bloqueia repetir a mesma", async () => {
    votePoll
      .mockResolvedValueOnce(serverResult([2, 1, 0]))
      .mockResolvedValueOnce(serverResult([2, 2, 0]));

    const { result } = renderHook(
      () => usePollVote({ pollId: "poll-1", initialPoll: makePoll() }),
      { wrapper },
    );

    await act(async () => result.current.vote("opt-a"));
    await waitFor(() => expect(result.current.isVoting).toBe(false));
    expect(result.current.selectedOptionIds).toEqual(["opt-a"]);

    await act(async () => result.current.vote("opt-b"));
    await waitFor(() => expect(result.current.isVoting).toBe(false));
    expect(votePoll).toHaveBeenCalledTimes(2);
    expect(result.current.selectedOptionIds).toEqual(["opt-a", "opt-b"]);
    expect(result.current.poll.total_votes).toBe(4);

    await act(async () => result.current.vote("opt-a"));
    expect(votePoll).toHaveBeenCalledTimes(2);
  });

  it("quem já votou numa opção pode votar em outra ao reabrir", async () => {
    votePoll.mockResolvedValueOnce(serverResult([1, 2, 0]));

    const { result } = renderHook(
      () =>
        usePollVote({
          pollId: "poll-1",
          initialPoll: makePoll({
            user_voted: true,
            user_vote_option_id: "opt-a",
          }),
        }),
      { wrapper },
    );

    expect(result.current.selectedOptionIds).toEqual(["opt-a"]);
    await act(async () => result.current.vote("opt-b"));
    await waitFor(() => expect(result.current.isVoting).toBe(false));
    expect(votePoll).toHaveBeenCalledTimes(1);
    expect(result.current.selectedOptionIds).toEqual(["opt-a", "opt-b"]);
  });

  it("escolha única continua bloqueando o segundo voto", async () => {
    const { result } = renderHook(
      () =>
        usePollVote({
          pollId: "poll-1",
          initialPoll: makePoll({
            allow_multiple_choice: false,
            user_voted: true,
            user_vote_option_id: "opt-a",
          }),
        }),
      { wrapper },
    );

    await act(async () => result.current.vote("opt-b"));
    expect(votePoll).not.toHaveBeenCalled();
  });
});
