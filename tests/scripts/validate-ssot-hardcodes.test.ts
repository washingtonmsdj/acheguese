import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DEFENSIVE_LOCAL_BOUNDS,
  HARDCODE_DECLARED_EXCLUSIONS,
  HARDCODE_SCAN_DIRS,
  HARDCODE_SCAN_FILES,
  evaluateLimitExpression,
  findHardcodeViolations,
  isHardcodeScanIgnored,
  runHardcodeValidation,
  validateDefensiveLocalBounds,
  type DefensiveLocalBound,
  type HardcodeFs,
} from "../../tools/architecture/validate-ssot-hardcodes";

const LIMIT_VIOLATION_TYPE = "Limite operacional hardcoded";

describe("validate-ssot-hardcodes defensive local bounds", () => {
  it("declares complete fail-closed coverage of src without phantom dirs", () => {
    expect(HARDCODE_SCAN_DIRS).toEqual([
      "src/app",
      "src/modules",
      "src/core",
      "src/integrations",
      "src/shared",
    ]);
    expect(HARDCODE_SCAN_DIRS).not.toContain("src/pages");
    expect(HARDCODE_SCAN_FILES).toContain("src/main.tsx");
    expect(HARDCODE_SCAN_FILES).toContain("src/App.tsx");
    for (const exclusion of HARDCODE_DECLARED_EXCLUSIONS) {
      expect(exclusion.rationale.length).toBeGreaterThan(0);
    }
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
      expect.objectContaining({
        file: "src/shared/utils/boundedJsonFetch.ts",
        constant: "MAX_EXTERNAL_JSON_BYTES",
        value: 1048576,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/shared/utils/sentryPathname.ts",
        constant: "MAX_SEGMENTS",
        value: 12,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/shared/utils/sentryPathname.ts",
        constant: "MAX_SEGMENT_LENGTH",
        value: 64,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/shared/utils/webVitals.ts",
        constant: "MAX_PENDING_REPORTS",
        value: 16,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/shared/utils/sqlSanitization.ts",
        constant: "MAX_SEARCH_TERMS",
        value: 8,
        classification: "defensive-local-bound",
      }),
      expect.objectContaining({
        file: "src/shared/validation/passwordPolicy.ts",
        constant: "MIN_LENGTH",
        value: 12,
        classification: "defensive-local-bound",
      }),
    ]);

    for (const bound of DEFENSIVE_LOCAL_BOUNDS) {
      expect(bound.scope.length).toBeGreaterThan(0);
      expect(bound.rationale.length).toBeGreaterThan(0);
    }
  });

  it("accepts the exact reviewed declarations in their owner files", () => {
    const files = [
      ...new Set(DEFENSIVE_LOCAL_BOUNDS.map((bound) => bound.file)),
    ];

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

describe("validate-ssot-hardcodes evasions", () => {
  const runtimeFile = "src/core/pricing/services/Service.ts";
  const evasions: Array<[string, string, string]> = [
    ["multiline assignment", "const price =\n  10;", "Preco hardcoded"],
    ["quoted key", 'const item = { "price": 10 };', "Preco hardcoded"],
    [
      "underscore separator",
      "const item = { price: 1_000 };",
      "Preco hardcoded",
    ],
    ["exponent", "const item = { price: 1e3 };", "Preco hardcoded"],
    ["hex", "const item = { price: 0x10 };", "Preco hardcoded"],
    ["parenthesized", "const item = { price: (10) };", "Preco hardcoded"],
    ["leading dot", "const item = { price: .5 };", "Preco hardcoded"],
    ["typed declaration", "const price: number = 10;", "Preco hardcoded"],
    ["bracket assignment", 'obj["price"] = 10;', "Preco hardcoded"],
    ["integer latitude", "const point = { lat: -13 };", "Coordenada hardcoded"],
    [
      "integer longitude",
      "const point = { longitude: 38 };",
      "Coordenada hardcoded",
    ],
    [
      "template status",
      "const item = { status: `active` };",
      "Status hardcoded",
    ],
    ["assigned status", "const status = 'pending';", "Status hardcoded"],
    [
      "quoted status key",
      'const item = { "status": "approved" };',
      "Status hardcoded",
    ],
    ["typed limit", "const MAX_QUEUE: number = 10;", LIMIT_VIOLATION_TYPE],
    ["exponent limit", "const MAX_QUEUE = 1e3;", LIMIT_VIOLATION_TYPE],
    ["hex limit", "const MAX_QUEUE = 0x10;", LIMIT_VIOLATION_TYPE],
    ["parenthesized limit", "const MAX_QUEUE = (10);", LIMIT_VIOLATION_TYPE],
    ["object limit", "const cfg = { MAX_QUEUE: 10 };", LIMIT_VIOLATION_TYPE],
    [
      "template uuid",
      "const id = `123e4567-e89b-12d3-a456-426614174000`;",
      "UUID hardcoded",
    ],
    [
      "multiline mock import",
      'import {\n  fixture,\n} from "./mock-data";',
      "Import de mock em runtime",
    ],
    [
      "dynamic mock import",
      'const mod = await import("./__mocks__/service");',
      "Import de mock em runtime",
    ],
    [
      "mock require",
      'const mod = require("/data/mock/service");',
      "Import de mock em runtime",
    ],
  ];

  it.each(evasions)("flags %s", (_name, snippet, type) => {
    const findings = findHardcodeViolations(runtimeFile, snippet);
    expect(findings.map((finding) => finding.type)).toContain(type);
  });

  it.each([
    "Service.js",
    "Service.jsx",
    "Service.mjs",
    "Service.mts",
    "Service.cjs",
  ])("scans %s, not only .ts/.tsx", (name) => {
    const findings = findHardcodeViolations(
      `src/core/pricing/services/${name}`,
      "const item = { price: 10 };",
    );
    expect(findings).toHaveLength(1);
  });

  it("evaluates numeric spellings in limit expressions", () => {
    expect(evaluateLimitExpression("512 * 1024")).toBe(524288);
    expect(evaluateLimitExpression("1_000")).toBe(1000);
    expect(evaluateLimitExpression("0x10")).toBe(16);
    expect(evaluateLimitExpression("(10)")).toBe(10);
    expect(evaluateLimitExpression("1e3")).toBe(1000);
    expect(evaluateLimitExpression("2 ** 10")).toBe(1024);
  });
});

describe("validate-ssot-hardcodes precise ignore and false positives", () => {
  it("does not ignore runtime files by mock/Example substring", () => {
    for (const file of [
      "src/core/pricing/MockPricing.tsx",
      "src/core/pricing/ExampleMenu.ts",
      "src/core/mockery/service.ts",
      "src/core/pricing/mockData2.ts",
    ]) {
      expect(isHardcodeScanIgnored(file)).toBe(false);
      expect(
        findHardcodeViolations(file, "const item = { price: 10 };"),
      ).toHaveLength(1);
    }
  });

  it("ignores only exact declared segments and names", () => {
    for (const file of [
      "src/core/pricing/__tests__/service.ts",
      "src/core/pricing/mocks/service.ts",
      "src/core/pricing/constants/pricing.ts",
      "src/core/pricing/config/pricing.ts",
      "src/core/pricing/types/pricing.ts",
      "src/core/pricing/dev/demo.ts",
      "src/core/pricing/service.test.ts",
      "src/core/pricing/service.spec.tsx",
      "src/core/pricing/mockData.ts",
      "src/integrations/supabase/types.generated.ts",
    ]) {
      expect(isHardcodeScanIgnored(file)).toBe(true);
      expect(
        findHardcodeViolations(file, "const item = { price: 10 };"),
      ).toEqual([]);
    }
  });

  it("does not flag comments, comparisons, types or sentinels", () => {
    const clean = [
      "// price: 10",
      "/* lat: -12.9714, status = 'active' */",
      "/** @example center: { latitude: -12.9714, longitude: -38.5014 } */",
      "if (item.price === 10 && item.status === 'active') run();",
      "if (item.price >= 10) run();",
      "const center = { latitude: 0, longitude: 0.0 };",
      'const NIL = "00000000-0000-0000-0000-000000000000";',
      'const MAX = "ffffffff-ffff-ffff-ffff-ffffffffffff";',
      'interface Filter { status?: "active" | "inactive"; }',
      'interface Filter2 { status: "active" | "inactive"; }',
      'function list(status: Status | null = "pending") { return status; }',
      "const item = { price: source.price, lat: coords.lat };",
      "const MAX_QUEUE = CONFIG.maxQueue;",
      "const url = /^https?:\\/\\//.test(value); const price = source.price;",
    ].join("\n");
    expect(
      findHardcodeViolations("src/core/pricing/services/Service.ts", clean),
    ).toEqual([]);
  });
});

function fakeFs(
  files: Record<string, string>,
  unreadable = new Set<string>(),
): HardcodeFs {
  const normalize = (path: string) =>
    path.replace(/\\/g, "/").replace(/^\/repo\/?/, "");
  const dirs = new Set<string>(["", "src"]);
  for (const file of Object.keys(files)) {
    const parts = file.split("/");
    for (let index = 1; index < parts.length; index += 1) {
      dirs.add(parts.slice(0, index).join("/"));
    }
  }
  return {
    existsSync: (path) => {
      const normalized = normalize(path);
      return normalized in files || dirs.has(normalized);
    },
    readdirSync: (path) => {
      const normalized = normalize(path);
      if (!dirs.has(normalized)) throw new Error(`ENOENT ${normalized}`);
      const prefix = normalized ? `${normalized}/` : "";
      const entries = new Set<string>();
      for (const candidate of [...Object.keys(files), ...dirs]) {
        if (candidate.startsWith(prefix) && candidate !== normalized) {
          entries.add(candidate.slice(prefix.length).split("/")[0]);
        }
      }
      return [...entries];
    },
    statSync: (path) => {
      const normalized = normalize(path);
      if (normalized in files) {
        return { isDirectory: () => false, isFile: () => true };
      }
      if (dirs.has(normalized)) {
        return { isDirectory: () => true, isFile: () => false };
      }
      throw new Error(`ENOENT ${normalized}`);
    },
    readFileSync: (path) => {
      const normalized = normalize(path);
      if (unreadable.has(normalized)) throw new Error(`EACCES ${normalized}`);
      if (!(normalized in files)) throw new Error(`ENOENT ${normalized}`);
      return files[normalized];
    },
  };
}

function completeTree(): Record<string, string> {
  const clean = "export const value = source.value;\n";
  return {
    "src/app/a.ts": clean,
    "src/modules/a.ts": clean,
    "src/core/a.ts": clean,
    "src/integrations/a.ts": clean,
    "src/shared/a.ts": clean,
    "src/dev/preview.tsx": clean,
    "src/assets/logo.png": "",
    "src/styles/global.css": "",
    "src/index.css": "",
    "src/main.tsx": clean,
    "src/App.tsx": clean,
    "src/vite-env.d.ts": clean,
    "src/react-fetchpriority.d.ts": clean,
  };
}

describe("validate-ssot-hardcodes fail-closed scan", () => {
  it("passes a complete declared tree and counts scanned files", () => {
    const result = runHardcodeValidation({
      rootDir: "/repo",
      fs: fakeFs(completeTree()),
      bounds: [],
    });
    expect(result.errors).toEqual([]);
    expect(result.violations).toEqual([]);
    expect(result.scannedFiles).toBe(9);
  });

  it("fails when a declared scan directory is missing", () => {
    const tree = completeTree();
    delete tree["src/core/a.ts"];
    const result = runHardcodeValidation({
      rootDir: "/repo",
      fs: fakeFs(tree),
      bounds: [],
    });
    expect(result.errors.join("\n")).toContain("src/core");
  });

  it("fails when a declared scan file is missing", () => {
    const tree = completeTree();
    delete tree["src/main.tsx"];
    const result = runHardcodeValidation({
      rootDir: "/repo",
      fs: fakeFs(tree),
      bounds: [],
    });
    expect(result.errors.join("\n")).toContain("src/main.tsx");
  });

  it("fails on an unclassified new top-level entry under src", () => {
    const tree = {
      ...completeTree(),
      "src/novo/a.ts": "export const x = 1;\n",
    };
    const result = runHardcodeValidation({
      rootDir: "/repo",
      fs: fakeFs(tree),
      bounds: [],
    });
    expect(result.errors.join("\n")).toContain("src/novo");
  });

  it("fails when a scanned file is unreadable instead of skipping it", () => {
    const result = runHardcodeValidation({
      rootDir: "/repo",
      fs: fakeFs(completeTree(), new Set(["src/app/a.ts"])),
      bounds: [],
    });
    expect(result.errors.join("\n")).toContain("src/app/a.ts");
  });

  it("has no false positive on the real repository", () => {
    const result = runHardcodeValidation();
    expect(result.errors).toEqual([]);
    expect(result.violations).toEqual([]);
    expect(result.scannedFiles).toBeGreaterThan(2000);
  });
});

describe("validate-ssot-hardcodes registry validation", () => {
  const bound: DefensiveLocalBound = {
    file: "src/core/realtime/services/RealtimeService.ts",
    constant: "MAX_ACTIVE_SUBSCRIPTIONS",
    value: 32,
    classification: "defensive-local-bound",
    scope: "instance",
    rationale: "bounds fan-out",
  };

  it("accepts a registry entry matching the code", () => {
    expect(
      validateDefensiveLocalBounds(
        [bound],
        () => "const MAX_ACTIVE_SUBSCRIPTIONS = 32;",
      ),
    ).toEqual([]);
  });

  it("rejects duplicates, missing files, stale and divergent entries", () => {
    expect(
      validateDefensiveLocalBounds(
        [bound, bound],
        () => "const MAX_ACTIVE_SUBSCRIPTIONS = 32;",
      ).join("\n"),
    ).toContain("duplicado");
    expect(
      validateDefensiveLocalBounds([bound], () => {
        throw new Error("ENOENT");
      }).join("\n"),
    ).toContain("ausente/ilegivel");
    expect(
      validateDefensiveLocalBounds(
        [bound],
        () => "export const other = 1;",
      ).join("\n"),
    ).toContain("obsoleto");
    expect(
      validateDefensiveLocalBounds(
        [bound],
        () => "const MAX_ACTIVE_SUBSCRIPTIONS = 33;",
      ).join("\n"),
    ).toContain("divergente");
    expect(
      validateDefensiveLocalBounds(
        [{ ...bound, file: "src/dev/preview.ts" }],
        () => "const MAX_ACTIVE_SUBSCRIPTIONS = 32;",
      ).join("\n"),
    ).toContain("fora da cobertura");
  });
});
