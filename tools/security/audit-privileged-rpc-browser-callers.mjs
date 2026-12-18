import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runSupabaseCli } from "../supabase/supabase-cli-runner.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const SRC_ROOT = path.join(ROOT, "src");
const PRIVILEGED_RPC_SQL = [
  "select distinct p.proname",
  "from pg_proc p",
  "join pg_namespace n on n.oid = p.pronamespace",
  "where n.nspname = 'public'",
  "and has_function_privilege('service_role', p.oid, 'EXECUTE')",
  "and not has_function_privilege('authenticated', p.oid, 'EXECUTE')",
  "and not has_function_privilege('anon', p.oid, 'EXECUTE')",
  "order by p.proname;",
].join(" ");
// Call head in every spelling the browser can use: `.rpc(`, `.rpc?.(`,
// `["rpc"](`, `['rpc']?.(` and the typed `callRPC(` wrapper, each with an
// optional generic argument list. The first argument itself is parsed by
// readFirstArgument below, never assumed to be a plain quoted literal.
const RPC_CALL_HEAD_RE =
  /(?:\.rpc|\[\s*["'`]rpc["'`]\s*\]|\bcallRPC\b|\bcallLooseRpc\b)(?:\s*<[\s\S]{0,500}?>)?\s*(?:\?\.)?\s*\(/g;
const BROWSER_SOURCE_RE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST_SOURCE_RE = /\.(?:spec|test)\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const RPC_NAME_RE = /^[A-Za-z0-9_]+$/;
// The only sanctioned dynamic dispatches: two wrappers forward their
// `functionName` parameter, and every wrapper caller is checked literally.
// Any other non-literal RPC name is unprovable, so it fails closed.
const DYNAMIC_WRAPPERS = [
  {
    file: "src/integrations/supabase/services/supabaseHelpers.ts",
    arg: "functionName",
  },
  {
    file: "src/core/communication-territorial/services/CommunicationTerritorialService.ts",
    arg: "functionName as never",
  },
];

function normalize(filePath) {
  return filePath.replaceAll("\\", "/");
}

function isBrowserSource(filePath, root) {
  const relative = normalize(path.relative(root, filePath));
  return (
    BROWSER_SOURCE_RE.test(relative) &&
    !relative.endsWith("/types.generated.ts") &&
    !relative.includes("/__tests__/") &&
    !TEST_SOURCE_RE.test(relative)
  );
}

function walk(directory, root, visitedDirs = new Set()) {
  // Follow symlinks (a linked file/dir is still shipped browser code) but
  // never loop: each real directory is scanned once. Any unreadable entry
  // throws, so an unscannable tree can never report as clean.
  const realDirectory = realpathSync(directory);
  if (visitedDirs.has(realDirectory)) return [];
  visitedDirs.add(realDirectory);

  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      files.push(...walk(fullPath, root, visitedDirs));
    } else if (stats.isFile() && isBrowserSource(fullPath, root)) {
      files.push(fullPath);
    }
  }
  return files;
}

// Raw text of the first argument after a call head: up to the top-level
// comma or closing paren, respecting string/template literals and nesting.
function readFirstArgument(content, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < content.length; i += 1) {
    const char = content[i];
    if (quote) {
      if (char === "\\") i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "(" || char === "[" || char === "{") depth += 1;
    else if (char === ")" || char === "]" || char === "}") {
      if (depth === 0) return content.slice(start, i);
      depth -= 1;
    } else if (char === "," && depth === 0) {
      return content.slice(start, i);
    }
  }
  return content.slice(start);
}

// A statically known RPC name: one string/template literal without
// interpolation, or a `+` concatenation of such literals. Anything else
// (identifier, interpolated template, call, member access) is dynamic.
function staticRpcName(rawArgument) {
  const argument = rawArgument.trim();
  const literal = "[\"'`][A-Za-z0-9_]*[\"'`]";
  const concatRe = new RegExp(`^${literal}(?:\\s*\\+\\s*${literal})*$`);
  if (!concatRe.test(argument)) return null;
  const tokens = [...argument.matchAll(new RegExp(literal, "g"))].map(
    (match) => match[0],
  );
  if (tokens.some((token) => token[0] !== token.at(-1))) return null;
  return tokens.map((token) => token.slice(1, -1)).join("");
}

export function parsePrivilegedRpcRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(
      "Privileged RPC query returned no rows; refusing to audit against an empty set",
    );
  }
  const names = new Set();
  for (const row of rows) {
    const name = row?.proname;
    if (typeof name !== "string" || !RPC_NAME_RE.test(name)) {
      throw new Error(
        `Privileged RPC query returned an invalid proname: ${JSON.stringify(name)}`,
      );
    }
    if (names.has(name)) {
      throw new Error(`Privileged RPC query returned a duplicate: ${name}`);
    }
    names.add(name);
  }
  return names;
}

function readRemotePrivilegedRpcNames() {
  const result = runSupabaseCli(
    ["db", "query", "--linked", "--agent=no", "-o", "json", PRIVILEGED_RPC_SQL],
    { cwd: ROOT },
  );

  if (result.error) {
    throw new Error(`Supabase CLI unavailable: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || "Remote Supabase query failed");
  }

  return parsePrivilegedRpcRows(JSON.parse(result.stdout));
}

export function collectDirectBrowserCalls(
  privilegedRpcNames,
  srcRoot = SRC_ROOT,
  root = ROOT,
) {
  if (!privilegedRpcNames || privilegedRpcNames.size === 0) {
    throw new Error(
      "Refusing to audit browser callers against an empty privileged RPC set",
    );
  }

  const findings = [];

  for (const filePath of walk(srcRoot, root)) {
    const content = readFileSync(filePath, "utf8");
    const relative = normalize(path.relative(root, filePath));
    for (const match of content.matchAll(RPC_CALL_HEAD_RE)) {
      // A wrapper definition (`function callRPC<...>(functionName: ...)`)
      // is not a call; its forwarding site is allowlisted exactly below.
      if (
        /^(?:callRPC|callLooseRpc)\b/.test(match[0]) &&
        /function\s+$/.test(content.slice(Math.max(0, match.index - 20), match.index))
      ) {
        continue;
      }
      const rawArgument = readFirstArgument(
        content,
        match.index + match[0].length,
      );
      const rpcName = staticRpcName(rawArgument);
      const line = content.slice(0, match.index).split("\n").length;

      if (rpcName === null) {
        if (
          DYNAMIC_WRAPPERS.some(
            (wrapper) =>
              wrapper.file === relative && wrapper.arg === rawArgument.trim(),
          )
        ) {
          continue;
        }
        findings.push({
          file: relative,
          line,
          rpcName: `<dynamic: ${rawArgument.trim().slice(0, 80)}>`,
        });
      } else if (privilegedRpcNames.has(rpcName)) {
        findings.push({ file: relative, line, rpcName });
      }
    }
  }

  return findings;
}

function main() {
  const privilegedRpcNames = readRemotePrivilegedRpcNames();
  const findings = collectDirectBrowserCalls(privilegedRpcNames);

  if (findings.length > 0) {
    console.error("Direct browser calls to privileged RPCs detected:");
    for (const finding of findings) {
      console.error(`- ${finding.file}:${finding.line} -> ${finding.rpcName}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(
    `Privileged RPC browser caller audit passed: ${privilegedRpcNames.size} remote RPC name(s), zero direct browser calls.`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    console.error(
      `Privileged RPC browser caller audit failed: ${error.message}`,
    );
    process.exitCode = 1;
  }
}
