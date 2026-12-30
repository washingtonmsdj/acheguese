import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { validatePollRpcAdvisorMappings } from "../../tools/security/validate-poll-rpc-advisor-mappings.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const mappingPath = join(
  repoRoot,
  "docs/09-reference/governance/security/POLL_RPC_ADVISOR_MAPPINGS.json",
);
const canonical = JSON.parse(readFileSync(mappingPath, "utf8"));
const validNow = new Date("2026-08-12T12:00:00.000Z");

describe("individual Poll Advisor mappings", () => {
  it("certifies exact fingerprints, grants, policy and non-generic exceptions", () => {
    expect(validatePollRpcAdvisorMappings(canonical, validNow)).toEqual([]);
  });

  it("rejects a changed Vote fingerprint", () => {
    const register = structuredClone(canonical);
    register.mappings.find(
      (mapping: { id: string }) => mapping.id === "POLL-VOTE-AUTH-20260812",
    ).definitionMd5 = "changed";
    expect(validatePollRpcAdvisorMappings(register, validNow)).toContain(
      "MAPPING_DEFINITIONMD5_INVALID:POLL-VOTE-AUTH-20260812",
    );
  });

  it("static recertification: sole current blocker is the expired register", () => {
    // Grants/timeouts re-verified statically 2026-12-14; fingerprints are
    // stale since the 2026-09-26 statement_timeout hardening, so renewal
    // requires remote recapture and must not be faked by extending dates.
    expect(
      validatePollRpcAdvisorMappings(
        canonical,
        new Date("2026-12-14T12:00:00.000Z"),
      ),
    ).toEqual(["MAPPING_REGISTER_EXPIRED"]);
    expect(canonical.staticRecertification.fingerprintStatus).toBe(
      "stale-pending-remote-recapture",
    );
  });

  it("rejects a statement timeout that diverges from the hardening migrations", () => {
    const register = structuredClone(canonical);
    register.mappings.find(
      (mapping: { id: string }) => mapping.id === "POLL-CREATE-AUTH-20260812",
    ).statementTimeout = "3s";
    expect(validatePollRpcAdvisorMappings(register, validNow)).toContain(
      "MAPPING_STATEMENTTIMEOUT_INVALID:POLL-CREATE-AUTH-20260812",
    );
  });

  it("rejects PUBLIC or anonymous mutation grants", () => {
    const register = structuredClone(canonical);
    const vote = register.mappings.find(
      (mapping: { id: string }) => mapping.id === "POLL-VOTE-AUTH-20260812",
    );
    vote.grants.public = true;
    vote.grants.anon = true;
    expect(validatePollRpcAdvisorMappings(register, validNow)).toEqual(
      expect.arrayContaining([
        "MAPPING_GRANTS_INVALID:POLL-VOTE-AUTH-20260812",
      ]),
    );
  });

  it("rejects a missing territorial policy, generic mapping and expired register", () => {
    const register = structuredClone(canonical);
    const vote = register.mappings.find(
      (mapping: { id: string }) => mapping.id === "POLL-VOTE-AUTH-20260812",
    );
    delete vote.policy;
    vote.exceptionId = "EXC-2026-07-15-POSTGREST-SECURITY-DEFINER-COMMANDS";
    register.validUntil = "2026-08-11";
    const issues = validatePollRpcAdvisorMappings(register, validNow);
    expect(issues).toEqual(
      expect.arrayContaining([
        "POLL_VOTE_TERRITORIAL_POLICY_MISSING",
        "MAPPING_GENERIC_EXCEPTION_FORBIDDEN:POLL-VOTE-AUTH-20260812",
        "MAPPING_REGISTER_EXPIRED",
      ]),
    );
  });

  it("rejects an extra grant role widening the exception (onda 344B)", () => {
    const register = structuredClone(canonical);
    register.mappings[3].grants.service_role = true;
    expect(validatePollRpcAdvisorMappings(register, validNow)).toContain(
      "MAPPING_GRANTS_INVALID:POLL-VOTE-AUTH-20260812",
    );
  });

  it("rejects empty evidence/triggers and missing justification (onda 344B)", () => {
    const register = structuredClone(canonical);
    register.mappings[0].evidence = [""];
    register.mappings[0].triggers = [null];
    delete register.mappings[0].justification;
    expect(validatePollRpcAdvisorMappings(register, validNow)).toEqual(
      expect.arrayContaining([
        "MAPPING_EVIDENCE_MISSING:POLL-GET-ANON-20260812",
        "MAPPING_TRIGGERS_MISSING:POLL-GET-ANON-20260812",
        "MAPPING_JUSTIFICATION_MISSING:POLL-GET-ANON-20260812",
      ]),
    );
  });

  it("rejects divergent function/volatility and unknown fields (onda 344B)", () => {
    const register = structuredClone(canonical);
    register.mappings[0].function = "outra_funcao";
    register.mappings[0].volatility = "VOLATILE";
    register.mappings[0].extraGrant = "service_role";
    expect(validatePollRpcAdvisorMappings(register, validNow)).toEqual(
      expect.arrayContaining([
        "MAPPING_FUNCTION_INVALID:POLL-GET-ANON-20260812",
        "MAPPING_VOLATILITY_INVALID:POLL-GET-ANON-20260812",
        "MAPPING_UNKNOWN_FIELD:POLL-GET-ANON-20260812:extraGrant",
      ]),
    );
  });

  it("fails closed without throwing on malformed entries (onda 344B)", () => {
    const noException = structuredClone(canonical);
    delete noException.mappings[0].exceptionId;
    expect(validatePollRpcAdvisorMappings(noException, validNow)).toContain(
      "MAPPING_EXCEPTIONID_INVALID:POLL-GET-ANON-20260812",
    );
    const nullEntry = structuredClone(canonical);
    nullEntry.mappings[0] = null;
    expect(validatePollRpcAdvisorMappings(nullEntry, validNow)).toContain(
      "MAPPING_ENTRY_INVALID",
    );
  });
});
