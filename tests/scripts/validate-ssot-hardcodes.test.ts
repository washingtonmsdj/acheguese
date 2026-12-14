import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFENSIVE_LOCAL_BOUNDS,
  HARDCODE_SCAN_DIRS,
  findHardcodeViolations,
} from "../../tools/architecture/validate-ssot-hardcodes";

const LIMIT_VIOLATION_TYPE = "Limite operacional hardcoded";

describe("validate-ssot-hardcodes defensive local bounds", () => {
  it("covers the app runtime together with core, modules and shared runtime components", () => {
    expect(HARDCODE_SCAN_DIRS).toContain("src/app");
    expect(HARDCODE_SCAN_DIRS).toContain("src/core");
    expect(HARDCODE_SCAN_DIRS).toContain("src/modules");
    expect(HARDCODE_SCAN_DIRS).toContain("src/shared/components");
  });

  it("registers only the reviewed local bounds with ownership and rationale", () => {
    expect(DEFENSIVE_LOCAL_BOUNDS).toEqual([
      expect.objectContaining({
        file: "src/core/realtime/services/RealtimeService.ts",
        constant: "MAX_ACTIVE_SUBSCRIPTIONS",
        value: 32,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/realtime/services/RealtimeService.ts",
        constant: "MAX_RECENT_EVENT_FINGERPRINTS",
        value: 256,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/posts/services/postFeedCursor.ts",
        constant: "MAX_CURSOR_LENGTH",
        value: 512,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_QTY",
        value: 20,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_CART_LINES",
        value: 100,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_ID_LENGTH",
        value: 200,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_PICK_GROUPS",
        value: 20,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_PICK_IDS",
        value: 50,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_STORED_SCAN",
        value: 500,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/app/pages/nordeste/useCart.ts",
        constant: "MAX_CHANGE_CENTS",
        value: 10000000,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/auth/services/HibpService.ts",
        constant: "MAX_RESPONSE_BYTES",
        value: 524288,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/classifieds/jobs/services/vagaSalary.ts",
        constant: "MAX_SALARIO_TEXTO_LENGTH",
        value: 120,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/community-feed/components/imageDownload.ts",
        constant: "MAX_IMAGE_DOWNLOAD_BYTES",
        value: 10485760,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/mobility/services/chatMessage.ts",
        constant: "MAX_CHAT_MESSAGE_LENGTH",
        value: 2000,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/notifications/utils/pushRetryAfter.ts",
        constant: "MAX_RETRY_AFTER_SECONDS",
        value: 43200,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/notifications/utils/retryDeadlineStorage.ts",
        constant: "MAX_DEADLINE_AHEAD_MS",
        value: 43200000,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/core/mobility/delivery/order/OrderDraftService.ts",
        constant: "MAX_ORDER_ITEM_QUANTITY",
        value: 1000,
        classification: "defensive-local-bound",
      }),
    ]);

    for (const bound of DEFENSIVE_LOCAL_BOUNDS) {
      expect(bound.scope.length).toBeGreaterThan(0);
      expect(bound.rationale.length).toBeGreaterThan(0);
    }
  });

  it("accepts the exact reviewed declarations in their owner files", () => {
    const files = [...new Set(DEFENSIVE_LOCAL_BOUNDS.map((bound) => bound.file))];

    const limitViolations = files.flatMap((file) =>
      findHardcodeViolations(
        file,
        readFileSync(resolve(process.cwd(), file), "utf8"),
      ).filter((violation) => violation.type === LIMIT_VIOLATION_TYPE),
    );

    expect(limitViolations).toEqual([]);
  });

  it("does not allow the same declaration in a different file", () => {
    const findings = findHardcodeViolations(
      "src/core/realtime/services/AnotherService.ts",
      "const MAX_ACTIVE_SUBSCRIPTIONS = 32;",
    );

    expect(findings).toEqual([
      expect.objectContaining({ type: LIMIT_VIOLATION_TYPE }),
    ]);
  });

  it("requires review when a registered value changes", () => {
    const findings = findHardcodeViolations(
      "src/core/realtime/services/RealtimeService.ts",
      "const MAX_ACTIVE_SUBSCRIPTIONS = 33;",
    );

    expect(findings).toEqual([
      expect.objectContaining({ type: LIMIT_VIOLATION_TYPE }),
    ]);
  });

  it("registers expression bounds at their full evaluated value", () => {
    const accepted = findHardcodeViolations(
      "src/core/auth/services/HibpService.ts",
      "private static readonly MAX_RESPONSE_BYTES = 512 * 1024;",
    );
    const changed = findHardcodeViolations(
      "src/core/auth/services/HibpService.ts",
      "private static readonly MAX_RESPONSE_BYTES = 512 * 2048;",
    );

    expect(accepted).toEqual([]);
    expect(changed).toEqual([
      expect.objectContaining({ type: LIMIT_VIOLATION_TYPE }),
    ]);
  });

  it("continues to reject unregistered limits in a registered owner file", () => {
    const findings = findHardcodeViolations(
      "src/core/realtime/services/RealtimeService.ts",
      "const MAX_UNREVIEWED_QUEUE = 10;",
    );

    expect(findings).toEqual([
      expect.objectContaining({ type: LIMIT_VIOLATION_TYPE }),
    ]);
  });
});
