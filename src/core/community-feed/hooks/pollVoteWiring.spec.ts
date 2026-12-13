import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const hook = readFileSync(
  "src/core/community-feed/hooks/usePollVote.ts",
  "utf8",
);
const dto = readFileSync("src/core/posts/services/polls.queries.ts", "utf8");

describe("enquetes: fiação das barreiras pollMath (onda 4)", () => {
  it("usePollVote deriva percentuais e prazo do puro compartilhado", () => {
    expect(hook).toContain("resolvePollResults");
    expect(hook).toContain("resolvePollExpiry");
    expect(hook).toContain("sanitizeVoteCount");
    // divisão crua de percentual não volta
    expect(hook).not.toContain("opt.votes / initialPoll.total_votes");
    expect(hook).not.toContain("(opt.votes / totalVotes) * 100");
  });

  it("vote() recusa enquete encerrada antes de chamar a mutation", () => {
    const voteBody = hook.slice(hook.indexOf("const vote = async"));
    expect(voteBody).toContain("expiry.expired");
    expect(voteBody.indexOf("expiry.expired")).toBeLessThan(
      voteBody.indexOf("voteMutation.mutate"),
    );
  });

  it("parsePollDto saneia votes/position/total_votes na fronteira do DTO", () => {
    expect(dto).toContain("sanitizeVoteCount(requiredNumber(option, \"votes\"))");
    expect(dto).toContain(
      "sanitizeVoteCount(requiredNumber(option, \"position\"))",
    );
    expect(dto).toContain(
      "sanitizeVoteCount(requiredNumber(poll, \"total_votes\"))",
    );
  });
});
