import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const submitRideFeedback = vi.fn();

vi.mock("@/core/trust", () => ({
  OperationalTrustCommandService: {
    submitRideFeedback: (...args: unknown[]) => submitRideFeedback(...args),
  },
}));

import { MobilityTrustService } from "../MobilityTrustService";

const base = { rating: 2, reasonCode: "abusive_behavior", description: null };

describe("onda 317B — alvo do feedback de confianca da corrida (fail-closed)", () => {
  beforeEach(() => {
    submitRideFeedback.mockReset();
    submitRideFeedback.mockResolvedValue({ eventId: "e1", status: "recorded" });
  });

  it.each(["customer", "merchant", "driver", "courier"])(
    "papel explicito %s chega intacto ao comando",
    async (role) => {
      await MobilityTrustService.submitFeedback("ride-1", {
        ...base,
        subjectProfileId: role,
      });
      expect(submitRideFeedback).toHaveBeenCalledWith("ride-1", {
        subjectRole: role,
        rating: 2,
        reasonCode: "abusive_behavior",
        description: null,
      });
    },
  );

  it.each([
    "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d", // UUID do motorista (legado)
    "counterparty",
    "",
    "   ",
    "passenger",
    "DRIVER",
  ])("seletor nao provado %j lanca e nao chama o comando", (selector) => {
    expect(() =>
      MobilityTrustService.submitFeedback("ride-1", {
        ...base,
        subjectProfileId: selector,
      }),
    ).toThrow(/participante avaliado/i);
    expect(submitRideFeedback).not.toHaveBeenCalled();
  });

  it("corrida sem identidade lanca e nao chama o comando", () => {
    expect(() =>
      MobilityTrustService.submitFeedback("  ", {
        ...base,
        subjectProfileId: "driver",
      }),
    ).toThrow(/corrida/i);
    expect(submitRideFeedback).not.toHaveBeenCalled();
  });

  it("historico do passageiro oferece o papel (driver/courier), nao o UUID", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/modules/mobility/components/RideHistoryUnified.tsx"),
      "utf8",
    );
    expect(source).not.toContain("id: driverProfileId");
    expect(source).toContain('id: isMotoboy ? "courier" : "driver"');
  });
});
