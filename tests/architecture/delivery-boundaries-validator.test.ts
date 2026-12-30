import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectDeliveryBoundaryViolations,
  findDirectDeliveryWrites,
  findForbiddenCoreImports,
} from "../../tools/architecture/validate-delivery-architecture-boundaries";

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(process.cwd(), ".tmp-delivery-boundaries-"));
  roots.push(root);
  const dirs = [
    "src/modules/mobility/delivery/order",
    "src/modules/mobility/delivery/logistics",
    "src/modules/mobility/delivery/services",
    "src/core/mobility/delivery/order",
    "src/core/mobility/delivery/logistics",
    "src/core/mobility/delivery/services",
  ];
  for (const dir of dirs) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(
    join(
      root,
      "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
    ),
    'export class OrderDeliverySSOTService { static async list(s: any) { return s.from("orders").select("*"); } }\n',
  );
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("delivery boundaries validator (fail-closed)", () => {
  it("aceita a estrutura minima valida com leitura via .from().select()", () => {
    expect(collectDeliveryBoundaryViolations(makeRoot())).toEqual([]);
  });

  it("detecta import proibido em qualquer grafia que resolva para src/core proibido", () => {
    const file = "src/modules/mobility/delivery/services/Evil.ts";
    const sources = [
      'import { x } from "@/core/delivery/evil";',
      'import { x } from "../../../../core/delivery/evil";',
      'const m = await import("@/core/" + "orders/evil");',
      'const m = require("@/core/logistics/evil");',
      "import '@/core/order-delivery/evil';",
      'export * from "@/core//delivery/evil.ts";',
    ];
    for (const source of sources) {
      expect(findForbiddenCoreImports(file, source), source).toHaveLength(1);
    }
  });

  it("nao confunde segmentos legitimos nem comentarios com import proibido", () => {
    const file = "src/modules/business/gastronomy/hooks/useDeliveryAreas.ts";
    const source = [
      "/** SSOT: Consome DeliveryAreaService do core/delivery */",
      'import { DeliveryAreaService } from "@/core/business/services/GastronomyDeliveryAreaService";',
      'import { OrderDeliverySSOTService } from "@/core/mobility/delivery/services/OrderDeliverySSOTService";',
      'import { x } from "@/core/delivery-areas/evil";',
    ].join("\n");
    expect(findForbiddenCoreImports(file, source)).toEqual([]);
  });

  it("detecta write direto em tabela operacional em qualquer grafia", () => {
    const sources: Array<[string, string]> = [
      ["await s.from(`orders`).insert({});", "orders.insert"],
      ['await s.from( "order_items" ) . update({});', "order_items.update"],
      [
        'const T = "delivery_occurrences"; await s.from(T).delete();',
        "delivery_occurrences.delete",
      ],
      [
        "await s.from('order_timeline_events')['upsert']({});",
        "order_timeline_events.upsert",
      ],
      [
        "await s.from(TABLES.orders) /* x */ .insert({});",
        "orders.insert",
      ],
      ['await s.from("public.orders").insert({});', "orders.insert"],
    ];
    for (const [source, expected] of sources) {
      expect(findDirectDeliveryWrites(source), source).toEqual([expected]);
    }
  });

  it("nao flagra leitura nem write em tabela nao operacional", () => {
    expect(
      findDirectDeliveryWrites(
        'await s.from("orders").select("*").eq("id", id);',
      ),
    ).toEqual([]);
    expect(
      findDirectDeliveryWrites('await s.from("ride_requests").insert({});'),
    ).toEqual([]);
  });

  it("write em qualquer arquivo das arvores de delivery e violacao (nao so no shim)", () => {
    const root = makeRoot();
    writeFileSync(
      join(root, "src/core/mobility/delivery/services/Evil.mts"),
      "export const evil = (s: any) => s.from(`orders`).insert({});\n",
    );
    const violations = collectDeliveryBoundaryViolations(root);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("orders.insert");
    expect(violations[0]).toContain("Evil.mts");
  });

  it("servico real ausente e violacao, nao skip silencioso", () => {
    const root = makeRoot();
    rmSync(
      join(
        root,
        "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
      ),
    );
    const violations = collectDeliveryBoundaryViolations(root);
    expect(violations.some((v) => v.includes("Serviço SSOT"))).toBe(true);
  });

  it("subdominio obrigatorio como arquivo (nao diretorio) e violacao", () => {
    const root = makeRoot();
    // Subdominio obrigatorio canonico: core/mobility/delivery/order.
    rmSync(join(root, "src/core/mobility/delivery/order"), {
      recursive: true,
    });
    writeFileSync(join(root, "src/core/mobility/delivery/order"), "");
    const violations = collectDeliveryBoundaryViolations(root);
    expect(violations.some((v) => v.includes("delivery/order"))).toBe(true);
  });
});
