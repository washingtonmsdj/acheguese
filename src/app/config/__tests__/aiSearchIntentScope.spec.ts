import { describe, expect, it } from "vitest";
import { getActiveAISearchIntentTypes } from "../aiSearchIntentScope";

describe("AI assisted search lifecycle scope", () => {
  it("keeps Business and Services intents active (servicos ativo no portal)", () => {
    expect(getActiveAISearchIntentTypes()).toEqual([
      "business_search",
      "service_search",
    ]);
  });
});
