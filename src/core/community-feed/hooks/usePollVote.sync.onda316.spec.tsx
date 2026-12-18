import { describe, it, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Poll } from "@/shared/types/poll";

vi.mock("@/shared/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/core/posts/services", () => ({ PostsFacade: { polls: { votePoll: vi.fn() } } }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getRequiredActiveProfile: vi.fn() },
}));
vi.mock("@/core/feed", () => ({ communityFeedQueryKeys: { root: ["feed"] } }));

import { usePollVote } from "./usePollVote";

const poll = (over: Partial<Poll>): Poll => ({
  id: "p1",
  question: "Pergunta A?",
  options: [
    { id: "a", text: "Sim", votes: 3, percentage: 0 },
    { id: "b", text: "Não", votes: 2, percentage: 0 },
  ],
  total_votes: 5,
  expires_at: "",
  user_voted: false,
  ...over,
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("usePollVote sincronização da prop (onda 316B)", () => {
  it("trocar de enquete reseta pergunta, votos e já-votou", () => {
    const voted = poll({ user_voted: true, user_vote_option_id: "a" });
    const { result, rerender } = renderHook(
      ({ pollId, initialPoll }) => usePollVote({ pollId, initialPoll }),
      { wrapper, initialProps: { pollId: "p1", initialPoll: voted } },
    );
    expect(result.current.hasVoted).toBe(true);

    const other = poll({
      id: "p2",
      question: "Pergunta B?",
      options: [
        { id: "c", text: "Azul", votes: 1, percentage: 0 },
        { id: "d", text: "Verde", votes: 0, percentage: 0 },
      ],
      total_votes: 1,
    });
    rerender({ pollId: "p2", initialPoll: other });
    expect(result.current.poll.question).toBe("Pergunta B?");
    expect(result.current.poll.total_votes).toBe(1);
    expect(result.current.hasVoted).toBe(false);
  });

  it("refetch da mesma enquete com mais votos é adotado", () => {
    const { result, rerender } = renderHook(
      ({ initialPoll }) => usePollVote({ pollId: "p1", initialPoll }),
      { wrapper, initialProps: { initialPoll: poll({}) } },
    );
    rerender({
      initialPoll: poll({
        options: [
          { id: "a", text: "Sim", votes: 10, percentage: 0 },
          { id: "b", text: "Não", votes: 2, percentage: 0 },
        ],
        total_votes: 12,
      }),
    });
    expect(result.current.poll.total_votes).toBe(12);
    expect(result.current.poll.options[0].votes).toBe(10);
  });

  it("prop atrasada não desfaz voto já confirmado", () => {
    const voted = poll({ user_voted: true, user_vote_option_id: "a" });
    const { result, rerender } = renderHook(
      ({ initialPoll }) => usePollVote({ pollId: "p1", initialPoll }),
      { wrapper, initialProps: { initialPoll: voted } },
    );
    rerender({ initialPoll: poll({ total_votes: 4 }) });
    expect(result.current.hasVoted).toBe(true);
    expect(result.current.poll.total_votes).toBe(5);
    expect(result.current.poll.user_vote_option_id).toBe("a");
  });
});
