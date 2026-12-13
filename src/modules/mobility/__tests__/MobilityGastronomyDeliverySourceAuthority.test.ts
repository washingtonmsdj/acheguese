import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(relativePath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relativePath), "utf8");
}

describe("Gastronomy mobility source authority", () => {
  it("binds a delivery ride to an order owned by the authorized merchant", () => {
    // A criacao de entregas mora no broker mobility-create-rpc; a
    // validacao do vinculo pedido<->empresa mora no modulo
    // compartilhado mobilityCreationAuthorization. O mobility-rpc
    // (operacional) nao cria entregas e nao pode voltar a concentra-las.
    const broker = read("supabase/functions/mobility-create-rpc/index.ts");
    const shared = read(
      "supabase/functions/_shared/mobilityCreationAuthorization.ts",
    );
    const operationalRpc = read("supabase/functions/mobility-rpc/index.ts");
    const hook = read("src/modules/mobility/hooks/useMotoboy.ts");

    // O broker de criacao chama o portao de gastronomia sob o gate
    // do tipo de origem.
    expect(broker).toContain("requireGastronomyOrderSourceBinding");
    expect(broker).toContain('sourceType === "gastronomy"');
    expect(broker.indexOf('sourceType === "gastronomy"')).toBeLessThan(
      broker.indexOf("await requireGastronomyOrderSourceBinding("),
    );
    expect(operationalRpc).not.toContain(
      "requireGastronomyOrderSourceBinding",
    );

    // O portao de gastronomia delega pro validador parametrizado com
    // a origem e o rotulo de gastronomia (o de empresa usa o mesmo
    // validador desde a onda 2 de entregas).
    expect(shared).toContain("export async function requireGastronomyOrderSourceBinding");
    expect(shared).toMatch(
      /requireGastronomyOrderSourceBinding[\s\S]*?requireOrderSourceBinding\(\s*supabaseAdmin,\s*sourceId,\s*business,\s*"gastronomy",\s*"Gastronomy",\s*\)/,
    );

    // O validador confere dono, origem e empresa do pedido gravado.
    expect(shared).toContain('.from("orders")');
    expect(shared).toContain(
      '.select("id, merchant_profile_id, source_type, source_id, logistics_status")',
    );
    expect(shared).toContain(
      "order.merchant_profile_id !== business.profileId",
    );
    expect(shared).toContain("order.source_type !== sourceType");
    expect(shared).toContain(
      "order.source_id !== business.businessId",
    );
    expect(shared).toContain(
      "${label} order does not belong to the authorized business",
    );

    // Pedido terminal nao ganha entrega nova e pedido com entrega
    // ativa nao duplica.
    expect(shared).toContain(
      "${label} order is already in a terminal logistics state",
    );
    expect(shared).toContain(
      "${label} order already has an active delivery ride",
    );

    expect(hook).toContain(
      "sourceId: orderId",
    );
    expect(hook).toContain(
      "authorizationSourceId: restaurantId",
    );
  });
});
