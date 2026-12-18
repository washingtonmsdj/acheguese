import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectCommunicationBoundaryViolations,
  findCommunicationBoundaryViolations,
  findExposedInternalDbFunctions,
} from "../../tools/architecture/validate-communication-territorial-boundaries";

const FILE = "src/modules/communication-territorial/pages/Evil.tsx";
const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(process.cwd(), ".tmp-communication-boundaries-"));
  roots.push(root);
  mkdirSync(join(root, "src/modules/communication-territorial/pages"), {
    recursive: true,
  });
  mkdirSync(join(root, "supabase/migrations"), { recursive: true });
  writeFileSync(
    join(root, "src/modules/communication-territorial/pages/Ok.tsx"),
    'import { x } from "@/core/communication-territorial/services";\nexport const y = x;\n',
  );
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("communication-territorial boundaries validator (fail-closed)", () => {
  it("aceita estrutura minima valida e imports legitimos", () => {
    expect(collectCommunicationBoundaryViolations(makeRoot())).toEqual([]);
    const legit = [
      'import { a } from "@/core/communication-territorial/services";',
      'import { b } from "@/modules/communication-territorial/routes/x";',
      'import { c } from "../types";',
      'import { d } from "@/shared/ui/button";',
      "export const list = Array.from(new Set([1, 2]));",
      "// comentario citando .from( e @/modules/business nao e violacao",
      'const label = "texto com .rpc( dentro de string";',
    ].join("\n");
    expect(findCommunicationBoundaryViolations(FILE, legit)).toEqual([]);
  });

  it("detecta import de outro modulo em qualquer grafia que resolva", () => {
    const sources = [
      'import { a } from "@/modules/business/evil";',
      'import { a } from "../../business/evil";',
      'import { a } from "../../../modules/business/evil";',
      "import '@/modules/business/evil';",
      'export * from "@/modules/business";',
      'const m = await import(`@/modules/business/evil`);',
      'const m = require("@/mod" + "ules/business/evil");',
      'const P = "@/modules/business/evil"; const m = await import(P);',
      'import { a } from "@/modules\\\\business\\\\evil";',
      'import { a } from "@/modules/business/evil.ts?x=1";',
      'import { a } from "@/modules";',
      'vi.mock("@/modules/business/evil");',
    ];
    for (const source of sources) {
      expect(findCommunicationBoundaryViolations(FILE, source), source).toHaveLength(1);
    }
  });

  it("detecta acesso direto ao Supabase em qualquer grafia", () => {
    const sources = [
      'import { supabase } from "@/integrations/supabase/client";',
      'import { c } from "@/integrations";',
      'import { c } from "../../../integrations/client";',
      'import { createClient } from "@supabase/supabase-js";',
      "export const f = (s: any) => s.from('t').select('*');",
      'export const f = (s: any) => s["from"]("t");',
      "export const f = (s: any) => s?.rpc?.('fn');",
      'export const f = (s: any) => s . from ("t");',
      'export const f = (s: any) => s.from /* x */ ("t");',
      "export const f = (s: any) => s?.['rpc']?.('fn');",
    ];
    for (const source of sources) {
      expect(findCommunicationBoundaryViolations(FILE, source), source).toHaveLength(1);
    }
  });

  it("varre extensoes nao-ts e falha fechado sem arvore ou com symlink", () => {
    const root = makeRoot();
    writeFileSync(
      join(root, "src/modules/communication-territorial/pages/Evil.mts"),
      'import { supabase } from "@/integrations/supabase/client";\n',
    );
    writeFileSync(
      join(root, "src/modules/communication-territorial/pages/Evil2.js"),
      'import { a } from "@/modules/business/evil";\n',
    );
    const violations = collectCommunicationBoundaryViolations(root);
    expect(violations).toHaveLength(2);
    expect(violations.join("\n")).toContain("Evil.mts");
    expect(violations.join("\n")).toContain("Evil2.js");

    const empty = mkdtempSync(join(process.cwd(), ".tmp-communication-empty-"));
    roots.push(empty);
    expect(collectCommunicationBoundaryViolations(empty).length).toBeGreaterThan(0);

    const linked = makeRoot();
    symlinkSync(
      join(linked, "src/modules/communication-territorial/pages/Ok.tsx"),
      join(linked, "src/modules/communication-territorial/pages/Link.tsx"),
    );
    expect(collectCommunicationBoundaryViolations(linked)).toHaveLength(1);
  });

  it("grant interno: ordem, papel, quoted, ALL FUNCTIONS e comentario", () => {
    const fn = "communication_distribution_rank_score";
    const mig = (source: string, file = "supabase/migrations/1.sql") => [{ file, source }];
    // revoke antes do grant no mesmo arquivo nao limpa o grant posterior
    expect(
      findExposedInternalDbFunctions(
        mig(
          `REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM anon;` +
            `GRANT EXECUTE ON FUNCTION public.${fn}(text) TO anon;`,
        ),
      ),
    ).toHaveLength(1);
    // revoke de um papel nao limpa exposicao de outro
    expect(
      findExposedInternalDbFunctions([
        { file: "a.sql", source: `GRANT EXECUTE ON FUNCTION public.${fn}(text) TO anon, authenticated;` },
        { file: "b.sql", source: `REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM anon;` },
      ]),
    ).toHaveLength(1);
    // identificador quoted e ALL FUNCTIONS contam
    expect(
      findExposedInternalDbFunctions(
        mig(`GRANT EXECUTE ON FUNCTION "public"."${fn}"(text) TO "anon";`),
      ),
    ).toHaveLength(1);
    expect(
      findExposedInternalDbFunctions(
        mig("GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon;"),
      ),
    ).toHaveLength(4);
    // revoke comentado nao limpa; revoke real de todos os papeis limpa
    expect(
      findExposedInternalDbFunctions([
        { file: "a.sql", source: `GRANT EXECUTE ON FUNCTION public.${fn}(text) TO anon;` },
        { file: "b.sql", source: `-- REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM anon;` },
      ]),
    ).toHaveLength(1);
    expect(
      findExposedInternalDbFunctions([
        { file: "a.sql", source: `GRANT EXECUTE ON FUNCTION public.${fn}(text) TO authenticated;` },
        {
          file: "b.sql",
          source:
            `REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM PUBLIC;` +
            `REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM anon;` +
            `REVOKE EXECUTE ON FUNCTION public.${fn}(text) FROM authenticated;`,
        },
      ]),
    ).toEqual([]);
    // grant para papel interno e funcao publica legitima nao flagra
    expect(
      findExposedInternalDbFunctions(
        mig(
          `GRANT EXECUTE ON FUNCTION public.${fn}(text) TO service_role;` +
            "GRANT EXECUTE ON FUNCTION public.request_communication_channel(jsonb) TO authenticated;",
        ),
      ),
    ).toEqual([]);
  });
});
