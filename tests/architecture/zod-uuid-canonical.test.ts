import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Trava do schema Zod canônico de UUID (decisão 2026-12-14).
 *
 * O `.uuid` do zod/v3 aceita nil/max reservados como ID válido; o
 * formato canônico (`src/shared/utils/validation.ts`) rejeita. Todo
 * schema de ID em `src/` usa `uuidSchema` de
 * `src/shared/validation/uuidSchema.ts` — `.uuid(` direto reprova.
 *
 * Fora do escopo: `v.uuid()` de `supabase/functions/_shared/validation.ts`
 * é validador manual do Edge (não é Zod) e delega ao `isValidUUID`
 * do `_shared/security.ts`.
 */

const ROOT = process.cwd();

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
      ? [full]
      : [];
  });
}

describe("zod uuid canonical", () => {
  it("nenhum .uuid( direto em src/ fora de teste", () => {
    const offenders = walk(path.join(ROOT, "src"))
      .filter((file) => fs.readFileSync(file, "utf8").includes(".uuid("))
      .map((file) => path.relative(ROOT, file));
    expect(
      offenders,
      "use uuidSchema de @/shared/validation/uuidSchema (rejeita nil/max)",
    ).toEqual([]);
  });

  it("uuidSchema delega ao isValidUUID canônico", () => {
    const text = fs.readFileSync(
      path.join(ROOT, "src/shared/validation/uuidSchema.ts"),
      "utf8",
    );
    expect(text).toContain('from "@/shared/utils/validation"');
    expect(text).toContain("isValidUUID");
  });
});
