import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MAPPINGS_PATH = join(
  ROOT,
  "docs/09-reference/governance/security/POLL_RPC_ADVISOR_MAPPINGS.json",
);

const EXPECTED = new Map([
  [
    "POLL-GET-ANON-20260812",
    {
      role: "anon",
      function: "get_community_poll_for_post",
      volatility: "STABLE",
      signature: "get_community_poll_for_post(p_post_id uuid)",
      advisorCacheKey:
        "anon_security_definer_function_executable_public_get_community_poll_for_post_p_post_id uuid",
      exceptionId: "EXC-2026-08-12-POLL-GET-ANON-SECURITY-DEFINER",
      definitionMd5: "373bef417572dfebb6cd84bbe26cc93b",
      statementTimeout: "3s",
      public: false,
      anon: true,
      authenticated: true,
    },
  ],
  [
    "POLL-GET-AUTH-20260812",
    {
      role: "authenticated",
      function: "get_community_poll_for_post",
      volatility: "STABLE",
      signature: "get_community_poll_for_post(p_post_id uuid)",
      advisorCacheKey:
        "authenticated_security_definer_function_executable_public_get_community_poll_for_post_p_post_id uuid",
      exceptionId: "EXC-2026-08-12-POLL-GET-AUTH-SECURITY-DEFINER",
      definitionMd5: "373bef417572dfebb6cd84bbe26cc93b",
      statementTimeout: "3s",
      public: false,
      anon: true,
      authenticated: true,
    },
  ],
  [
    "POLL-CREATE-AUTH-20260812",
    {
      role: "authenticated",
      function: "create_post_with_poll",
      volatility: "VOLATILE",
      signature: "create_post_with_poll(payload jsonb)",
      advisorCacheKey:
        "authenticated_security_definer_function_executable_public_create_post_with_poll_payload jsonb",
      exceptionId: "EXC-2026-08-12-POLL-CREATE-AUTH-SECURITY-DEFINER",
      definitionMd5: "220205a5d9c6d953ae8bee1076629b51",
      statementTimeout: "5s",
      public: false,
      anon: false,
      authenticated: true,
    },
  ],
  [
    "POLL-VOTE-AUTH-20260812",
    {
      role: "authenticated",
      function: "cast_community_poll_vote",
      volatility: "VOLATILE",
      signature:
        "cast_community_poll_vote(p_poll_id uuid, p_option_id uuid, p_profile_id uuid)",
      advisorCacheKey:
        "authenticated_security_definer_function_executable_public_cast_community_poll_vote_p_poll_id uuid, p_option_id uuid, p_profile_id uuid",
      exceptionId: "EXC-2026-08-12-POLL-VOTE-AUTH-SECURITY-DEFINER",
      definitionMd5: "e460952f1cdcf85235c6c7779ab841e7",
      statementTimeout: "3s",
      public: false,
      anon: false,
      authenticated: true,
    },
  ],
]);

const MAPPING_FIELDS = new Set([
  "id",
  "role",
  "function",
  "signature",
  "advisorCacheKey",
  "exceptionId",
  "owner",
  "securityMode",
  "volatility",
  "searchPath",
  "statementTimeout",
  "grants",
  "definitionMd5",
  "policy",
  "justification",
  "evidence",
  "triggers",
]);

const GRANT_ROLES = ["public", "anon", "authenticated", "postgres"];

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyStringList(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === "string" && item.trim().length > 0)
  );
}

export function validatePollRpcAdvisorMappings(register, now = new Date()) {
  const issues = [];
  if (register?.schemaVersion !== "poll-rpc-advisor-mappings/v1") {
    issues.push("MAPPING_SCHEMA_INVALID");
  }
  if (register?.owner?.name !== "washingto silva") {
    issues.push("MAPPING_OWNER_INVALID");
  }
  if (register?.owner?.github !== "washingtonmsdj") {
    issues.push("MAPPING_OWNER_GITHUB_INVALID");
  }
  if (!Array.isArray(register?.mappings) || register.mappings.length !== 4) {
    issues.push("MAPPING_COUNT_INVALID");
    return issues;
  }

  if (!register.mappings.every(isPlainObject)) {
    issues.push("MAPPING_ENTRY_INVALID");
    return issues;
  }

  const ids = new Set(register.mappings.map((mapping) => mapping.id));
  if (ids.size !== register.mappings.length) issues.push("MAPPING_IDS_DUPLICATED");

  const validUntil = Date.parse(register.validUntil ?? "");
  if (!Number.isFinite(validUntil) || validUntil <= now.getTime()) {
    issues.push("MAPPING_REGISTER_EXPIRED");
  }

  for (const [id, expected] of EXPECTED) {
    const mapping = register.mappings.find((item) => item.id === id);
    if (!mapping) {
      issues.push(`MAPPING_MISSING:${id}`);
      continue;
    }
    for (const field of Object.keys(mapping)) {
      if (!MAPPING_FIELDS.has(field)) {
        issues.push(`MAPPING_UNKNOWN_FIELD:${id}:${field}`);
      }
    }
    for (const field of [
      "role",
      "function",
      "volatility",
      "signature",
      "advisorCacheKey",
      "exceptionId",
      "definitionMd5",
      "statementTimeout",
    ]) {
      if (mapping[field] !== expected[field]) {
        issues.push(`MAPPING_${field.toUpperCase()}_INVALID:${id}`);
      }
    }
    if (mapping.owner !== "postgres") issues.push(`MAPPING_OWNER_INVALID:${id}`);
    if (mapping.securityMode !== "SECURITY DEFINER")
      issues.push(`MAPPING_SECURITY_MODE_INVALID:${id}`);
    if (mapping.searchPath !== 'search_path=""')
      issues.push(`MAPPING_SEARCH_PATH_INVALID:${id}`);
    // Exact grant-role set: an extra role (e.g. service_role, revoked in
    // 20260810151941) must not widen the exception register silently.
    if (
      !isPlainObject(mapping.grants) ||
      Object.keys(mapping.grants).length !== GRANT_ROLES.length ||
      !GRANT_ROLES.every((role) => Object.hasOwn(mapping.grants, role)) ||
      mapping.grants.public !== expected.public ||
      mapping.grants.anon !== expected.anon ||
      mapping.grants.authenticated !== expected.authenticated ||
      mapping.grants.postgres !== true
    ) {
      issues.push(`MAPPING_GRANTS_INVALID:${id}`);
    }
    if (
      typeof mapping.exceptionId === "string" &&
      mapping.exceptionId.includes("POSTGREST-SECURITY-DEFINER-COMMANDS")
    ) {
      issues.push(`MAPPING_GENERIC_EXCEPTION_FORBIDDEN:${id}`);
    }
    if (
      typeof mapping.justification !== "string" ||
      mapping.justification.trim().length === 0
    ) {
      issues.push(`MAPPING_JUSTIFICATION_MISSING:${id}`);
    }
    if (!isNonEmptyStringList(mapping.evidence))
      issues.push(`MAPPING_EVIDENCE_MISSING:${id}`);
    if (!isNonEmptyStringList(mapping.triggers))
      issues.push(`MAPPING_TRIGGERS_MISSING:${id}`);
  }

  // Static recertification (2026-12-14): grants re-verified from migrations,
  // but fingerprints predate the 2026-09-26 statement_timeout hardening and
  // the register expired 2026-09-11. Renewal requires remote recapture;
  // until then MAPPING_REGISTER_EXPIRED above is the expected sole blocker.
  if (
    register.staticRecertification?.fingerprintStatus !==
    "stale-pending-remote-recapture"
  ) {
    issues.push("MAPPING_STATIC_RECERTIFICATION_MISSING");
  }

  const vote = register.mappings.find((item) => item.id === "POLL-VOTE-AUTH-20260812");
  if (vote?.policy !== "POLL_VOTE_TERRITORY_POLICY=TERRITORIAL_ENGAGEMENT_MEMBER_ALLOWED") {
    issues.push("POLL_VOTE_TERRITORIAL_POLICY_MISSING");
  }

  return issues;
}

function main() {
  const register = JSON.parse(readFileSync(MAPPINGS_PATH, "utf8"));
  const issues = validatePollRpcAdvisorMappings(register);
  if (issues.length > 0) {
    console.error("POLL_RPC_ADVISOR_MAPPINGS_BLOCKED");
    for (const issue of issues) console.error(`- ${issue}`);
    process.exit(1);
  }
  console.log("POLL_RPC_ADVISOR_MAPPINGS_PASS");
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
) {
  main();
}
