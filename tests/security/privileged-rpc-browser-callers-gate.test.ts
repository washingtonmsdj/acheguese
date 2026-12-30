import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs gate, no type declarations
import {
  collectDirectBrowserCalls,
  parsePrivilegedRpcRows,
} from "../../tools/security/audit-privileged-rpc-browser-callers.mjs";

const PRIVILEGED = new Set(["priv_rpc"]);
const roots: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(process.cwd(), ".privileged-rpc-gate-"));
  roots.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const target = join(root, relative);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  }
  return root;
}

function scan(root: string) {
  return collectDirectBrowserCalls(PRIVILEGED, join(root, "src"), root);
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("privileged RPC browser caller gate", () => {
  it("detects every literal spelling of a privileged call", () => {
    const root = fixture({
      "src/a.ts": 'supabase.rpc("priv_rpc");\n',
      "src/b.ts": "supabase.rpc(`priv_rpc`);\n",
      "src/c.ts": 'supabase["rpc"]("priv_rpc");\n',
      "src/d.ts": "supabase['rpc']?.('priv_rpc');\n",
      "src/e.ts": 'supabase.rpc?.("priv_rpc");\n',
      "src/f.ts": 'supabase.rpc("priv_" + \'rpc\');\n',
      "src/g.ts": 'callRPC("priv_rpc");\n',
      "src/h.mts": 'supabase.rpc("priv_rpc");\n',
      "src/i.js": 'supabase.rpc("priv_rpc");\n',
      "src/j.tsx": 'supabase.rpc(\n  "priv_rpc",\n  {},\n);\n',
      "src/k.ts": 'callLooseRpc("priv_rpc");\n',
    });
    const findings = scan(root);
    expect(findings).toHaveLength(11);
    expect(findings.every((f: { rpcName: string }) => f.rpcName === "priv_rpc")).toBe(true);
  });

  it("fails closed on dynamic RPC names outside the typed wrapper", () => {
    const root = fixture({
      "src/a.ts": 'const name = "priv_rpc";\nsupabase.rpc(name);\n',
      "src/b.ts": "supabase.rpc(`priv_${suffix}`);\n",
      "src/c.ts": "supabase.rpc(getName());\n",
      "src/integrations/supabase/services/supabaseHelpers.ts":
        "export async function callRPC(functionName: string) {\n  return supabase.rpc(functionName);\n}\n",
    });
    const findings = scan(root);
    expect(findings).toHaveLength(3);
    expect(
      findings.every((f: { rpcName: string }) => f.rpcName.startsWith("<dynamic:")),
    ).toBe(true);
  });

  it("follows symlinked browser sources", () => {
    const root = fixture({
      "src/real.ts": 'supabase.rpc("priv_rpc");\n',
      "outside/linked.ts": 'supabase.rpc("priv_rpc");\n',
    });
    symlinkSync(join(root, "outside", "linked.ts"), join(root, "src", "linked.ts"));
    expect(scan(root)).toHaveLength(2);
  });

  it("ignores tests and non-privileged literal calls", () => {
    const root = fixture({
      "src/a.ts": 'supabase.rpc("public_rpc");\n',
      "src/a.spec.ts": 'supabase.rpc("priv_rpc");\n',
      "src/__tests__/b.ts": 'supabase.rpc("priv_rpc");\n',
    });
    expect(scan(root)).toEqual([]);
  });

  it("refuses an empty or malformed privileged set instead of passing", () => {
    const root = fixture({ "src/a.ts": 'supabase.rpc("priv_rpc");\n' });
    expect(() =>
      collectDirectBrowserCalls(new Set(), join(root, "src"), root),
    ).toThrow(/empty privileged RPC set/);
    expect(() => parsePrivilegedRpcRows([])).toThrow(/no rows/);
    expect(() => parsePrivilegedRpcRows([{ proname: null }])).toThrow(
      /invalid proname/,
    );
    expect(() => parsePrivilegedRpcRows([{ proname: "a" }, { proname: "a" }])).toThrow(
      /duplicate/,
    );
    expect(parsePrivilegedRpcRows([{ proname: "priv_rpc" }])).toEqual(PRIVILEGED);
  });
});
