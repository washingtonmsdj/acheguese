import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function readProjectFile(path: string): string {
  return readFileSync(join(process.cwd(), path), "utf8");
}

function sliceBetween(source: string, start: string, end: string): string {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  expect(startIndex).toBeGreaterThanOrEqual(0);
  expect(endIndex).toBeGreaterThan(startIndex);
  return source.slice(startIndex, endIndex);
}

// Verdict by own statement block (precedent: motoboy onda 15). The broker
// handlers used to be cut with sliceBetween from one handler's signature to
// the NEXT handler's signature, so the verdict depended on the declaration
// order of handlers in mobility-rpc/index.ts: handleCreateDriverProfile is
// declared before handleGetDriverEarningsHistory, so the end anchor searched
// forward from the earnings handler was never found and the guard failed on
// a correct broker. functionBlock extracts exactly one function — from its
// own signature anchor to the closing brace of its own body — skipping
// strings, template literals and comments while counting braces, so
// reordering handlers cannot change the verdict. Declared scope: the
// signature anchor ends at the opening paren of a plain parameter list (no
// template literals or destructuring inside the signatures judged here),
// and regex literals are not told apart from division; the broker handlers
// judged here contain none.
function functionBlock(source: string, signature: string): string {
  const startIndex = source.indexOf(signature);
  expect(startIndex).toBeGreaterThanOrEqual(0);

  type Mode =
    | "code"
    | "single"
    | "double"
    | "template"
    | "lineComment"
    | "blockComment";
  let mode: Mode = "code";
  const templateExprDepths: number[] = [];
  // The signature anchor ends at the opening paren of the parameter list.
  let parenDepth = 1;
  let signatureClosed = false;
  let braceDepth = 0;

  for (let i = startIndex + signature.length; i < source.length; i++) {
    const ch = source[i];
    const next = i + 1 < source.length ? source[i + 1] : "";

    if (mode === "lineComment") {
      if (ch === "\n") mode = "code";
      continue;
    }
    if (mode === "blockComment") {
      if (ch === "*" && next === "/") {
        mode = "code";
        i++;
      }
      continue;
    }
    if (mode === "single" || mode === "double") {
      if (ch === "\\") {
        i++;
      } else if (ch === (mode === "single" ? "'" : '"')) {
        mode = "code";
      }
      continue;
    }
    if (mode === "template") {
      if (ch === "\\") {
        i++;
      } else if (ch === "`") {
        mode = "code";
      } else if (ch === "$" && next === "{") {
        templateExprDepths.push(braceDepth);
        braceDepth++;
        mode = "code";
        i++;
      }
      continue;
    }

    // mode === "code"
    if (ch === "'") {
      mode = "single";
      continue;
    }
    if (ch === '"') {
      mode = "double";
      continue;
    }
    if (ch === "`") {
      mode = "template";
      continue;
    }
    if (ch === "/" && next === "/") {
      mode = "lineComment";
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      mode = "blockComment";
      i++;
      continue;
    }

    if (
      ch === "}" &&
      templateExprDepths.length > 0 &&
      braceDepth === templateExprDepths[templateExprDepths.length - 1] + 1
    ) {
      // The closing brace of a template ${...} expression: back to template.
      braceDepth--;
      templateExprDepths.pop();
      mode = "template";
      continue;
    }

    if (!signatureClosed) {
      if (ch === "(") {
        parenDepth++;
      } else if (ch === ")") {
        parenDepth--;
        if (parenDepth === 0) signatureClosed = true;
      }
      continue;
    }

    if (ch === "{") {
      braceDepth++;
    } else if (ch === "}") {
      braceDepth--;
      if (braceDepth === 0) return source.slice(startIndex, i + 1);
    }
  }

  throw new Error(`Unterminated function block for signature: ${signature}`);
}

const g73Migration = readProjectFile(
  "docs/09-reference/migrations-pending/20260911152000_redact_driver_history_and_derive_feedback_targets_g73.sql",
);
const g74Migration = readProjectFile(
  "docs/09-reference/migrations-pending/20260911160000_server_owned_driver_earnings_read_model_g74.sql",
);
const mobilityRpc = readProjectFile("supabase/functions/mobility-rpc/index.ts");
const historyService = readProjectFile(
  "src/core/mobility/services/DriverRideHistoryReadService.ts",
);
const earningsService = readProjectFile(
  "src/core/mobility/services/DriverEarningsReadService.ts",
);
const queries = readProjectFile(
  "src/core/mobility/services/mobility.queries.ts",
);
const runtimeService = readProjectFile(
  "src/core/mobility/services/MobilityRuntimeService.ts",
);
const driverQueries = readProjectFile(
  "src/core/mobility/services/MobilityServiceDriverQueries.ts",
);
const driverOffers = readProjectFile(
  "src/modules/mobility/hooks/useDriverOffers.ts",
);
const feedbackPanel = readProjectFile(
  "src/core/mobility/components/driver/DriverTrustFeedbackPanel.tsx",
);
const trustCommand = readProjectFile(
  "src/core/trust/services/OperationalTrustCommandService.ts",
);

describe("G73/G74 private driver read models", () => {
  it("keeps terminal driver history service-role-only and user-owned", () => {
    expect(g73Migration).toContain(
      "CREATE OR REPLACE FUNCTION public.mobility_get_driver_ride_history",
    );
    expect(g73Migration).toContain("p_actor_user_id uuid");
    expect(g73Migration).toContain("profile.user_id = p_actor_user_id");
    expect(g73Migration).toContain(
      "FROM PUBLIC, anon, authenticated",
    );
    expect(g73Migration).toContain("TO service_role;");
    expect(g73Migration).not.toContain(
      "GRANT EXECUTE ON FUNCTION public.mobility_get_driver_ride_history(uuid, integer, integer)\n  TO authenticated",
    );

    const historyJson = sliceBetween(
      g73Migration,
      "pg_catalog.jsonb_build_object(\n          'id'",
      "RETURN pg_catalog.jsonb_build_object('rides'",
    );
    for (const forbidden of [
      "recipient_name",
      "recipient_phone",
      "passenger_profile_id",
      "driver_profile_id",
      "source_id",
      "package_description",
      "delivery_notes",
      "observation",
      "origin_lat",
      "origin_lng",
      "destination_lat",
      "destination_lng",
    ]) {
      expect(historyJson).not.toContain(`'${forbidden}'`);
    }
  });

  it("derives the authenticated driver inside mobility-rpc for history", () => {
    const handler = functionBlock(
      mobilityRpc,
      "async function handleGetDriverRideHistory(",
    );
    expect(handler).toContain('"mobility_get_driver_ride_history"');
    expect(handler).toContain("p_actor_user_id: auth.userId");
    expect(handler).not.toContain("driverProfileId");
    expect(handler).not.toContain("driver_profile_id");

    expect(historyService).toContain('action: "getDriverRideHistory"');
    expect(historyService).toContain('functionName: FUNCTION_NAME');
    expect(historyService).not.toContain('from("ride_requests")');
    expect(historyService).not.toContain("p_driver_profile_id");
    expect(historyService).not.toContain("_driverProfileId");
    expect(historyService).not.toContain("driverProfileId");
  });

  it("composes only accepted open rides with redacted terminal history", () => {
    expect(queries).toContain("DRIVER_OWNED_OPEN_RIDE_STATUSES");
    expect(queries).toContain("DriverRideHistoryReadService.list()");
    expect(queries).toContain('.in("status", DRIVER_OWNED_OPEN_RIDE_STATUSES)');
  });

  it("keeps preaccept offers on the canonical redacted broker", () => {
    expect(driverOffers).toContain("MobilityOfferService.getExclusiveOffer");
    expect(driverOffers).not.toContain("getRideWithAddresses");
    expect(driverOffers).not.toContain("getRidesByDriverProfile");
  });

  it("derives ride feedback targets server-side instead of sending profile UUIDs", () => {
    expect(g73Migration).toContain("p_subject_role text");
    expect(g73Migration).toContain("v_subject_profile_id := v_ride.driver_profile_id");
    expect(g73Migration).toContain("v_subject_profile_id := v_ride.passenger_profile_id");
    expect(trustCommand).toContain("p_subject_role: input.subjectRole");
    expect(feedbackPanel).not.toContain("OrderDeliverySSOTService");
    expect(feedbackPanel).not.toContain("passenger_profile_id");
    expect(feedbackPanel).not.toContain("source_id");
  });

  it("keeps driver earnings service-role-only and custody-attributed", () => {
    expect(g74Migration).toContain(
      "CREATE OR REPLACE FUNCTION public.mobility_get_driver_earnings_history",
    );
    expect(g74Migration).toContain("p_actor_user_id uuid");
    expect(g74Migration).toContain("profile.user_id = p_actor_user_id");
    expect(g74Migration).toContain("handoff_to_another_driver");
    expect(g74Migration).toContain("courier_settlement_allocation_required");
    expect(g74Migration).toContain("custody_handoff_history");
    expect(g74Migration).toContain("TO service_role;");
    expect(g74Migration).not.toContain(
      "GRANT EXECUTE ON FUNCTION public.mobility_get_driver_earnings_history(\n  uuid, timestamptz, integer\n) TO authenticated",
    );
  });

  it("routes every driver earnings consumer through the private broker read model", () => {
    const handler = functionBlock(
      mobilityRpc,
      "async function handleGetDriverEarningsHistory(",
    );
    expect(handler).toContain('"mobility_get_driver_earnings_history"');
    expect(handler).toContain("p_actor_user_id: auth.userId");
    expect(handler).not.toContain("driverProfileId");
    expect(handler).not.toContain("driver_profile_id");

    expect(earningsService).toContain('action: "getDriverEarningsHistory"');
    expect(earningsService).not.toContain('from("ride_requests")');
    expect(earningsService).not.toContain("p_driver_profile_id");
    expect(runtimeService).toContain("DriverEarningsReadService.total(driverProfileId");
    expect(driverQueries).toContain("DriverEarningsReadService.list(driverProfileId");
  });

  it("judges each broker handler by its own block, not by declaration order", () => {
    // The broker's real order: create-profile is declared BEFORE the two
    // read-model handlers. The old sliceBetween cut earnings from its own
    // signature to handleCreateDriverProfile's, which sits earlier in the
    // file, so the end anchor was never found. Each block below must be
    // exactly its own handler, whichever order they are declared in.
    const reordered = [
      "async function handleCreateDriverProfile() {",
      '  return rpc("create_driver_profile");',
      "}",
      "",
      "async function handleGetDriverEarningsHistory() {",
      '  return rpc("mobility_get_driver_earnings_history", {',
      "    p_actor_user_id: auth.userId,",
      "  });",
      "}",
      "",
      "async function handleGetDriverRideHistory() {",
      '  return rpc("mobility_get_driver_ride_history", {',
      "    p_actor_user_id: auth.userId,",
      "  });",
      "}",
    ].join("\n");

    const earnings = functionBlock(
      reordered,
      "async function handleGetDriverEarningsHistory(",
    );
    expect(earnings).toContain('"mobility_get_driver_earnings_history"');
    expect(earnings).toContain("p_actor_user_id: auth.userId");
    expect(earnings).not.toContain("handleCreateDriverProfile");
    expect(earnings).not.toContain("mobility_get_driver_ride_history");

    const history = functionBlock(
      reordered,
      "async function handleGetDriverRideHistory(",
    );
    expect(history).toContain('"mobility_get_driver_ride_history"');
    expect(history).not.toContain("handleGetDriverEarningsHistory");
    expect(history).not.toContain("mobility_get_driver_earnings_history");
  });

  it("does not let braces inside strings or comments close a handler block early", () => {
    const tricky = [
      "async function handleGetDriverEarningsHistory() {",
      '  const label = "}"; // a } inside a line comment',
      "  /* a { inside a block comment */",
      '  return rpc("mobility_get_driver_earnings_history");',
      "}",
      "async function handleSomethingElse() { return 1; }",
    ].join("\n");

    const block = functionBlock(
      tricky,
      "async function handleGetDriverEarningsHistory(",
    );
    expect(block).toContain('"mobility_get_driver_earnings_history"');
    expect(block).not.toContain("handleSomethingElse");
  });

  it("fails when the handler anchor is missing", () => {
    expect(() =>
      functionBlock(
        "async function handleSomethingElse() { return 1; }",
        "async function handleGetDriverEarningsHistory(",
      ),
    ).toThrow();
  });
});
