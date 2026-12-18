import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

type Status = "active" | "paused";

/** Extrai `chave: { status: "..." }` de um registry executável. */
function registryStatuses(path: string): Record<string, Status> {
  const source = read(path);
  const entries = [
    ...source.matchAll(
      /^ {2}(\w+): \{[^}]*?status: "(active|paused)"/gms,
    ),
  ].map((match) => [match[1], match[2]] as const);
  return Object.fromEntries(entries);
}

/** Extrai as declarações `` `chave: active|paused` `` do README. */
function readmeStatuses(readme: string): Record<string, Status> {
  const entries = [
    ...readme.matchAll(/`(\w+): (active|paused)`/g),
  ].map((match) => [match[1], match[2]] as const);
  // Chave duplicada com status divergente não pode passar despercebida.
  expect(entries.length).toBe(new Set(entries.map(([key]) => key)).size);
  return Object.fromEntries(entries);
}

describe("README = registry real (lifecycle + rollout + links)", () => {
  const readme = read("README.md");

  it("espelha chave a chave productModuleRegistry + platformCapabilityRegistry", () => {
    const expected = {
      ...registryStatuses("src/app/config/productModuleRegistry.ts"),
      ...registryStatuses("src/app/config/platformCapabilityRegistry.ts"),
    };
    // Sanidade do parser: os dois registries têm dezenas de chaves.
    expect(Object.keys(expected).length).toBeGreaterThan(25);
    expect(readmeStatuses(readme)).toEqual(expected);
  });

  it("aponta a autoridade única de rollout territorial", () => {
    const authorityPaths = [
      "src/core/rollout/services/RolloutService.ts",
      "supabase/functions/admin-rollout-rpc/index.ts",
    ];
    expect(readme).toContain("module_rollouts");
    expect(readme).toContain("autoridade única");
    for (const path of authorityPaths) {
      expect(readme).toContain(`\`${path}\``);
      expect(existsSync(resolve(root, path))).toBe(true);
    }
  });

  it("não tem link relativo quebrado", () => {
    const links = [...readme.matchAll(/\]\((\.[^)#\s]+)(?:#[^)]*)?\)/g)].map(
      (match) => match[1].replace(/^\.\//, ""),
    );
    expect(links.length).toBeGreaterThan(0);
    const broken = links.filter((link) => !existsSync(resolve(root, link)));
    expect(broken).toEqual([]);
  });
});
