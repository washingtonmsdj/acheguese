import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(__dirname, "../..");

function readProjectFile(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

describe("delivery rpc broker security", () => {
  it("routes delivery mutations through an authenticated broker", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const config = readProjectFile("supabase/config.toml");
    const broker = readProjectFile(
      "src/core/mobility/delivery/services/DeliveryRpcService.ts",
    );
    const ssotService = readProjectFile(
      "src/core/mobility/delivery/services/OrderDeliverySSOTService.ts",
    );

    expect(config).toContain("[functions.delivery-rpc]");
    expect(config).toMatch(/\[functions\.delivery-rpc\]\s+verify_jwt = true/);

    expect(edgeFunction).toContain("function requireUser(");
    expect(edgeFunction).toContain('getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY")');
    expect(edgeFunction).toContain(".from(\"orders\")");
    expect(edgeFunction).toContain(".from(\"profiles\")");
    expect(edgeFunction).toContain(".from(\"profile_members\")");
    expect(edgeFunction).toContain(".from(\"user_roles\")");
    expect(edgeFunction).toContain("requireOrderActor");
    expect(edgeFunction).toContain("requireCreateOrderActor");
    expect(edgeFunction).toContain("allowCustomer: false");
    expect(edgeFunction).toContain("allowMerchant: true");
    expect(edgeFunction).toContain("allowCourier: true");
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_create_order"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_transition_logistics_status"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_mark_picked_up"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_attach_delivery_proof"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_mark_delivered"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_transition_financial_status"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_report_occurrence"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_resolve_occurrence"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_update_order_notes"');
    expect(edgeFunction).toContain('supabaseAdmin.rpc("delivery_update_order_source_metadata"');
    expect(edgeFunction).not.toMatch(/p_user_id:\s*params\./);
    expect(edgeFunction).not.toMatch(/p_user_id:\s*rawBody/);

    expect(broker).toContain('const FUNCTION_NAME = "delivery-rpc"');
    expect(ssotService).toContain("DeliveryRpcService.invoke");
    expect(ssotService).not.toMatch(/\.rpc(?:<[^>]+>)?\(\s*["']delivery_/);
  });

  it("keeps backing delivery tables read-only to browser roles", () => {
    const migration = readProjectFile(
      "supabase/migrations/20260909205630_close_delivery_direct_table_writes_g30.sql",
    );
    const architectureGuard = readProjectFile(
      "tools/architecture/validate-delivery-architecture-boundaries.ts",
    );

    for (const table of [
      "public.orders",
      "public.order_items",
      "public.delivery_occurrences",
    ]) {
      expect(migration).toContain("REVOKE INSERT, UPDATE, DELETE");
      expect(migration).toContain(`ON TABLE ${table}`);
    }

    for (const policy of [
      "orders_insert",
      "orders_update",
      "order_items_insert",
      "delivery_occurrences_insert",
      "delivery_occurrences_update",
    ]) {
      expect(migration).toContain(`DROP POLICY IF EXISTS ${policy}`);
    }

    expect(migration).toContain(
      'CREATE POLICY "Admins can view orders"',
    );
    expect(architectureGuard).toContain("delivery_occurrences");
    expect(architectureGuard).toContain("order_timeline_events");
  });

  it("revokes direct browser execution of backing delivery RPCs", () => {
    const migration = readProjectFile(
      "supabase/migrations/20260707222343_route_delivery_order_rpcs_through_edge_function.sql",
    );

    for (const signature of [
      "public.delivery_create_order(",
      "public.delivery_transition_logistics_status(",
      "public.delivery_mark_picked_up(",
      "public.delivery_attach_delivery_proof(",
      "public.delivery_mark_delivered(",
      "public.delivery_transition_financial_status(",
      "public.delivery_report_occurrence(",
      "public.delivery_resolve_occurrence(",
      "public.delivery_update_order_notes(",
      "public.delivery_update_order_source_metadata(",
    ]) {
      expect(migration).toContain(`REVOKE ALL ON FUNCTION ${signature}`);
      expect(migration).toContain("FROM PUBLIC, anon, authenticated");
      expect(migration).toContain(`GRANT EXECUTE ON FUNCTION ${signature}`);
      expect(migration).toContain("TO service_role");
    }

    expect(migration).toContain("delivery-rpc");
  });

  it("validates financial breakdown consistency in edge and database", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const migration = readProjectFile(
      "supabase/migrations/20261212130000_orders_financial_breakdown_consistency.sql",
    );

    // Edge: mesma regra do SettlementContextService, antes do RPC.
    expect(edgeFunction).toContain("function validateFinancialBreakdown(");
    expect(edgeFunction).toContain("validateFinancialBreakdown(breakdown);");
    expect(edgeFunction).toContain(
      "must equal itemsTotal + deliveryFee - discountTotal",
    );
    expect(edgeFunction).toContain("cannot exceed orderTotal");
    expect(edgeFunction).toContain(
      "inconsistent with orderTotal - platformFeeAmount - courierAmount",
    );
    // Pedido nao nasce pago na edge (mesma regra do PaymentContextService).
    expect(edgeFunction).toContain("INITIAL_FINANCIAL_STATUSES");
    expect(edgeFunction).toMatch(
      /p_financial_status: requireEnum\([\s\S]*?INITIAL_FINANCIAL_STATUSES,/,
    );

    // DB: CHECK constraints espelham a regra para qualquer escrita.
    for (const constraint of [
      "orders_order_total_matches_breakdown",
      "orders_merchant_net_within_total",
      "orders_merchant_net_consistent",
      "orders_platform_fee_within_total",
      "orders_courier_amount_within_total",
    ]) {
      expect(migration).toContain(constraint);
    }
    expect(migration).toContain(
      "order_total = items_total + delivery_fee - discount_total",
    );
    expect(migration).toContain(
      "merchant_net_amount = order_total - platform_fee_amount - courier_amount",
    );
  });

  it("derives item line_total and items_total in edge, RPC and database", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const migration = readProjectFile(
      "supabase/migrations/20261212140000_order_items_line_total_consistency.sql",
    );

    // Edge: line_total recalculado em centavos, divergente recusado e
    // itemsTotal precisa fechar com a soma dos itens.
    expect(edgeFunction).toContain(
      "must equal quantity * unit_price + addons_total",
    );
    expect(edgeFunction).toContain(
      "must equal sum of orderItems line_total",
    );
    expect(edgeFunction).toContain("line_total: lineTotalCents / 100");
    expect(edgeFunction).not.toContain(
      "line_total: optionalMoney(item.line_total",
    );

    // DB: CHECK da formula + addons nao negativo.
    expect(migration).toContain("order_items_line_total_matches_formula");
    expect(migration).toContain(
      "line_total = quantity * unit_price + addons_total",
    );
    expect(migration).toContain("order_items_addons_total_non_negative");

    // RPC: recusa line_total divergente, soma os itens contra items_total
    // e grava o valor derivado (fallback inclui addons_total).
    expect(migration).toContain("line_total divergente do calculo esperado");
    expect(migration).toContain("items_total divergente da soma dos itens");
    expect(migration).toContain(
      "v_line_total := v_quantity * v_unit_price + v_addons_total",
    );
    expect(migration).not.toContain("COALESCE((v_item->>'line_total')");
  });

  it("validates snapshot addons and integer quantity in edge, RPC and database", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const migration = readProjectFile(
      "supabase/migrations/20261212150000_order_items_snapshot_addons_quantity.sql",
    );
    const previousMigration = readProjectFile(
      "supabase/migrations/20261212140000_order_items_line_total_consistency.sql",
    );

    // Edge: snapshot nao vai mais cru; addon fracionario ou soma
    // divergente do addons_total e recusado antes do RPC.
    expect(edgeFunction).toContain("function normalizeItemSnapshot(");
    expect(edgeFunction).toContain(
      "must equal unit_price * quantity",
    );
    expect(edgeFunction).toContain(
      "sum of total_price must equal addons_total",
    );
    expect(edgeFunction).toContain("normalizeItemSnapshot(");
    expect(edgeFunction).not.toContain(
      "item_snapshot: normalizeObject(item.item_snapshot",
    );

    // DB/RPC: quantity inteira validada antes do cast, snapshot
    // conferido no loop e CHECK de faixa para escrita nova.
    expect(migration).toContain("order_items_quantity_within_range");
    expect(migration).toContain("quantity BETWEEN 1 AND 1000");
    expect(migration).toContain(
      "quantity deve ser inteiro entre 1 e 1000",
    );
    expect(migration).toContain(
      "soma dos addons do snapshot divergente de addons_total",
    );
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.delivery_create_order(",
    );
    // Regressao onda 4: migration anterior sem cabecalho da funcao.
    expect(previousMigration).toContain(
      "CREATE OR REPLACE FUNCTION public.delivery_create_order(",
    );
  });

  it("validates snapshot variant/base against unit_price in edge, RPC, DB and CI", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const migration = readProjectFile(
      "supabase/migrations/20261212160000_order_items_snapshot_variant_base.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/delivery-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-delivery-migrations-postgres.sh",
    );

    // Edge: ajuste assinado, variante exige base e a soma fecha com o
    // unit_price cobrado antes do RPC.
    expect(edgeFunction).toContain("function requireSignedMoney(");
    expect(edgeFunction).toContain("required with variant");
    expect(edgeFunction).toContain(
      "base_unit_price + variant.price_adjustment must equal unit_price",
    );

    // DB/RPC: CHECK do snapshot + RPC recusando divergencia/sem base.
    expect(migration).toContain(
      "order_items_snapshot_variant_matches_unit_price",
    );
    expect(migration).toContain(
      "base_unit_price + variant.price_adjustment divergente de unit_price",
    );
    expect(migration).toContain("variant do snapshot invalida ou sem base_unit_price");
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.delivery_create_order(",
    );

    // CI Postgres efemero aplica as migrations e exercita o RPC, em
    // vez de so conferir texto (gate de producao segue separado).
    expect(workflow).toContain("image: postgres:16");
    expect(workflow).toContain("verify-delivery-migrations-postgres.sh");
    expect(ciScript).toContain("2026121216");
    expect(ciScript).toContain("variant divergente foi aceita");
    expect(ciScript).toContain("delivery migrations postgres: OK");
  });

  it("validates structured_item pizza against charged amounts in edge, RPC, DB and CI", () => {
    const edgeFunction = readProjectFile("supabase/functions/delivery-rpc/index.ts");
    const migration = readProjectFile(
      "supabase/migrations/20261212170000_order_items_structured_item_consistency.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/delivery-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-delivery-migrations-postgres.sh",
    );

    expect(edgeFunction).toContain("function normalizeStructuredItem(");
    expect(edgeFunction).toContain(
      "structured_item must match unit_price/quantity/addons_total/line_total",
    );
    expect(migration).toContain(
      "order_items_structured_item_matches_charged",
    );
    expect(migration).toContain(
      "structured_item divergente de unit_price/quantity/addons_total/line_total",
    );
    expect(migration).toContain(
      "structured_item flavor_unit_price divergente da regra de preco",
    );
    expect(migration).toContain(
      "CREATE OR REPLACE FUNCTION public.delivery_create_order(",
    );
    expect(workflow).toContain("2026121217");
    expect(ciScript).toContain("2026121217");
    expect(ciScript).toContain("structured_item divergente foi aceito");
    expect(ciScript).toContain(
      "CHECK de structured_item nao recusou insert divergente",
    );
  });

  it("audits historical rows and validates the NOT VALID checks", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212180000_validate_delivery_financial_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-delivery-financial-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/delivery-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-delivery-migrations-postgres.sh",
    );

    // As 17 CHECKs das ondas 2026121213-17 entram na auditoria e no
    // VALIDATE; nenhuma fica NOT VALID esquecida.
    for (const constraint of [
      "orders_items_total_non_negative",
      "orders_delivery_fee_non_negative",
      "orders_discount_total_non_negative",
      "orders_order_total_non_negative",
      "orders_order_total_matches_breakdown",
      "orders_platform_fee_non_negative",
      "orders_merchant_net_non_negative",
      "orders_courier_amount_non_negative",
      "orders_platform_fee_within_total",
      "orders_merchant_net_within_total",
      "orders_courier_amount_within_total",
      "orders_merchant_net_consistent",
      "order_items_addons_total_non_negative",
      "order_items_line_total_matches_formula",
      "order_items_quantity_within_range",
      "order_items_snapshot_variant_matches_unit_price",
      "order_items_structured_item_matches_charged",
    ]) {
      expect(migration).toContain(constraint);
      expect(audit).toContain(constraint);
    }

    // Migration fail-closed: ausente ou historico sujo nomeia a
    // constraint e aponta a auditoria; ja validada e no-op.
    expect(migration).toContain("VALIDATE CONSTRAINT");
    expect(migration).toContain("convalidated");
    expect(migration).toContain(
      "audit-delivery-financial-constraints.sql",
    );
    expect(migration).toContain("linha historica viola");

    // Auditoria e somente leitura e nao quebra no snapshot sujo
    // (cast numerico protegido por jsonb_typeof).
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");
    expect(audit).toContain("jsonb_typeof(item_snapshot->'base_unit_price')");

    // CI prova o ciclo inteiro com historico sujo semeado antes das
    // CHECKs: auditoria aponta, VALIDATE falha sem meio-validar,
    // limpeza libera e 17/17 ficam convalidated.
    expect(workflow).toContain("2026121218");
    expect(workflow).toContain("audit-delivery-financial-constraints.sql");
    expect(ciScript).toContain("2026121218");
    expect(ciScript).toContain("VALIDATE aceitou historico divergente");
    expect(ciScript).toContain("17 constraints validadas");
  });

  it("checks money columns outside delivery in DB, audit, validate and CI", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212190000_money_columns_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212200000_validate_money_check_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-money-check-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 5 CHECKs da onda 21 nascem NOT VALID na migration e entram
    // na auditoria do legado e no VALIDATE; nenhuma fica esquecida.
    for (const constraint of [
      "billing_plans_price_cents_non_negative",
      "catalog_pricing_policy_price_cents_non_negative",
      "catalog_pricing_policy_setup_fee_cents_non_negative",
      "user_subscriptions_price_cents_non_negative",
      "ad_campaigns_budget_spent_within_total",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }

    // Regras: preco nunca negativo (NULL so nas colunas nullable) e
    // gasto de campanha nunca acima do orcamento.
    expect(migration).toContain("CHECK (price_cents >= 0) NOT VALID");
    expect(migration).toContain(
      "CHECK (setup_fee_cents IS NULL OR setup_fee_cents >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (price_cents IS NULL OR price_cents >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (budget_spent <= budget_total) NOT VALID",
    );

    // Saneamento do legado e guiado, nunca automatico: a migration
    // nao apaga nem zera linha historica por conta propria.
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao de delivery: ausente ou historico
    // sujo nomeia a constraint e aponta a auditoria; validada e no-op.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("audit-money-check-constraints.sql");
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro: historico sujo, NOT VALID recusando
    // escrita nova, auditoria apontando, VALIDATE falhando sem
    // meio-validar, limpeza e 5/5 convalidated.
    expect(workflow).toContain("2026121219");
    expect(workflow).toContain("2026121220");
    expect(workflow).toContain("audit-money-check-constraints.sql");
    expect(ciScript).toContain("2026121219");
    expect(ciScript).toContain("2026121220");
    expect(ciScript).toContain("VALIDATE aceitou historico divergente");
    expect(ciScript).toContain("5 constraints validadas");
    expect(ciScript).toContain("money check migrations postgres: OK");
  });

  it("checks promotions money in DB, audit, validate and CI (onda 23)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212210000_promotions_money_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212220000_validate_promotions_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-promotions-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 5 CHECKs da onda 23 nascem NOT VALID na migration e entram
    // na auditoria do legado e no VALIDATE; nenhuma fica esquecida.
    for (const constraint of [
      "promotions_discount_value_non_negative",
      "promotions_percentage_discount_within_100",
      "promotions_min_purchase_non_negative",
      "promotions_max_discount_non_negative",
      "promotions_usage_count_within_limit",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }

    // Regras: desconto nunca negativo, percentual nunca acima de
    // 100 (lendo o type gravado -- fecha no banco a ressalva da onda
    // 22 do update sem type), compra minima/desconto maximo nunca
    // negativos e uso nunca acima do limite.
    expect(migration).toContain(
      "CHECK (discount_value IS NULL OR discount_value >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (type <> 'percentage' OR discount_value IS NULL OR discount_value <= 100) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (min_purchase IS NULL OR min_purchase >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (max_discount IS NULL OR max_discount >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (usage_limit IS NULL OR usage_count IS NULL OR usage_count <= usage_limit) NOT VALID",
    );

    // A tabela promotions nao nasceu da linhagem: a migration NAO
    // inventa um CREATE TABLE que poderia divergir da tabela real. Em
    // producao ela nao existe: avisa e segue, sem travar a fila.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).toContain("to_regclass('public.promotions')");
    expect(migration).toContain("public.promotions ausente neste banco");
    expect(migration).toContain("RAISE NOTICE");
    expect(migration).not.toContain("RAISE EXCEPTION");

    // Saneamento do legado e guiado, nunca automatico: a migration
    // nao apaga nem zera linha historica por conta propria.
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21: ausente ou
    // historico sujo nomeia a constraint e aponta a auditoria;
    // validada e no-op.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("audit-promotions-money-constraints.sql");
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script da onda 21:
    // ausencia da tabela nomeada, historico sujo, NOT VALID recusando
    // escrita nova, auditoria apontando, VALIDATE falhando sem
    // meio-validar, limpeza e 5/5 convalidated.
    expect(workflow).toContain("2026121221");
    expect(workflow).toContain("2026121222");
    expect(workflow).toContain("audit-promotions-money-constraints.sql");
    expect(ciScript).toContain("2026121221");
    expect(ciScript).toContain("2026121222");
    expect(ciScript).toContain("public.promotions ausente");
    expect(ciScript).toContain(
      "VALIDATE de promotions aceitou historico divergente",
    );
    expect(ciScript).toContain("5 constraints de promotions validadas");
    expect(ciScript).toContain(
      "promotions money check migrations postgres: OK",
    );
  });

  it("checks coupons discount/count in DB, audit, validate and CI (onda 24)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212230000_coupons_money_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212240000_validate_coupons_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-coupons-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 4 CHECKs da onda 24 nascem NOT VALID na migration e entram
    // na auditoria do legado e no VALIDATE; nenhuma fica esquecida.
    for (const constraint of [
      "coupons_usos_non_negative",
      "coupons_max_usos_non_negative",
      "coupons_usos_within_max",
      "coupons_discount_valid_for_type",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }

    // Regras: usos/max_usos nunca negativos, usos nunca acima do
    // maximo (max_usos 0/NULL = sem limite) e desconto numerico
    // valido pro tipo gravado (percentual 1-100, valor > 0).
    expect(migration).toContain(
      "CHECK (usos IS NULL OR usos >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (max_usos IS NULL OR max_usos >= 0) NOT VALID",
    );
    expect(migration).toContain(
      "CHECK (max_usos IS NULL OR max_usos = 0 OR usos IS NULL OR usos <= max_usos) NOT VALID",
    );
    expect(migration).toContain("coupons_discount_valid_for_type");
    expect(migration).toContain("'porcentagem', 'valor'");

    // A tabela coupons tambem nao nasceu da linhagem: a migration
    // NAO inventa um CREATE TABLE que poderia divergir da tabela
    // real e falha nomeando a ausencia quando ela nao existe.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).toContain("to_regclass('public.coupons')");
    expect(migration).toContain("tabela public.coupons ausente");

    // Saneamento do legado e guiado, nunca automatico.
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("audit-coupons-money-constraints.sql");
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121223");
    expect(workflow).toContain("2026121224");
    expect(workflow).toContain("audit-coupons-money-constraints.sql");
    expect(ciScript).toContain("2026121223");
    expect(ciScript).toContain("2026121224");
    expect(ciScript).toContain("public.coupons ausente");
    expect(ciScript).toContain(
      "VALIDATE de coupons aceitou historico divergente",
    );
    expect(ciScript).toContain("4 constraints de coupons validadas");
    expect(ciScript).toContain(
      "coupons money check migrations postgres: OK",
    );
  });

  it("checks menu money NaN in DB, audit, validate and CI (onda 25)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212250000_menu_money_not_nan_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212260000_validate_menu_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-menu-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );
    const menuService = readProjectFile(
      "src/core/business/services/MenuService.ts",
    );
    const menuMoney = readProjectFile(
      "src/core/business/services/menuMoney.ts",
    );

    // As 3 CHECKs anti-NaN da onda 25 nascem NOT VALID e entram na
    // auditoria do legado, no VALIDATE e no CI; nenhuma esquecida.
    for (const constraint of [
      "menu_items_base_price_not_nan",
      "menu_item_addons_price_not_nan",
      "menu_item_variants_price_adjustment_not_nan",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");

    // As tabelas de cardapio nasceram da linhagem: a migration nao
    // inventa CREATE TABLE nem corrige o legado sozinha.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23/24.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain("audit-menu-money-constraints.sql");
    expect(validate).toContain("linha historica viola");

    // App fail-closed: SSOT menuMoney sobre o parseFareMoney, leitura
    // do item sem Number() cru e escrita recusada antes do banco.
    expect(menuMoney).toContain("parseFareMoney");
    expect(menuMoney).toContain("parsePriceAdjustment");
    expect(menuService).toContain("from './menuMoney'");
    expect(menuService).not.toContain(
      "price: Number(row.price ?? row.base_price ?? 0)",
    );
    expect(menuService).toContain("isValidMenuPrice(input.price)");
    expect(menuService).toContain(
      "isValidPriceAdjustment(input.price_adjustment)",
    );

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121225");
    expect(workflow).toContain("2026121226");
    expect(workflow).toContain("audit-menu-money-constraints.sql");
    expect(ciScript).toContain("2026121225");
    expect(ciScript).toContain("2026121226");
    expect(ciScript).toContain(
      "VALIDATE de cardapio aceitou historico divergente",
    );
    expect(ciScript).toContain("3 constraints de cardapio validadas");
    expect(ciScript).toContain(
      "menu money check migrations postgres: OK",
    );
  });

  it("checks delivery and pizza money NaN in DB, audit, validate and CI (onda 26)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212300000_delivery_pizza_money_not_nan_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212310000_validate_delivery_pizza_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-delivery-pizza-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 14 CHECKs anti-NaN da onda 26 (7 orders + 3 order_items +
    // 4 pizzaria) nascem NOT VALID e entram na auditoria do legado,
    // no VALIDATE e no CI; nenhuma esquecida.
    for (const constraint of [
      "orders_items_total_not_nan",
      "orders_delivery_fee_not_nan",
      "orders_discount_total_not_nan",
      "orders_order_total_not_nan",
      "orders_platform_fee_amount_not_nan",
      "orders_merchant_net_amount_not_nan",
      "orders_courier_amount_not_nan",
      "order_items_unit_price_not_nan",
      "order_items_addons_total_not_nan",
      "order_items_line_total_not_nan",
      "pizza_sizes_base_price_not_nan",
      "pizza_flavors_base_price_not_nan",
      "pizza_edges_price_not_nan",
      "pizza_doughs_price_adjustment_not_nan",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");

    // As tabelas nasceram da linhagem: a migration nao inventa
    // CREATE TABLE nem corrige o legado sozinha.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23/24/25.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-delivery-pizza-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121230");
    expect(workflow).toContain("2026121231");
    expect(workflow).toContain(
      "audit-delivery-pizza-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121230");
    expect(ciScript).toContain("2026121231");
    expect(ciScript).toContain(
      "VALIDATE de delivery/pizzaria aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "14 constraints de delivery/pizzaria validadas",
    );
    expect(ciScript).toContain(
      "delivery pizza money check migrations postgres: OK",
    );
  });

  it("checks mobility money NaN in DB, audit, validate and CI (onda 27)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212340000_mobility_money_not_nan_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212350000_validate_mobility_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-mobility-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 10 CHECKs anti-NaN da onda 27 (5 pricing_rules + 1
    // pricing_additional_fees + 1 mobility_price_quotes + 2
    // ride_requests + 1 driver_routes) nascem NOT VALID e entram
    // na auditoria do legado, no VALIDATE e no CI; nenhuma
    // esquecida. O multiplier de pricing_peak_hour_multipliers
    // fica fora de proposito: a CHECK dele tem teto (<= 5.0) e o
    // NaN, maior que qualquer numero, ja e recusado por ela.
    for (const constraint of [
      "pricing_rules_base_fare_not_nan",
      "pricing_rules_price_per_km_not_nan",
      "pricing_rules_price_per_minute_not_nan",
      "pricing_rules_minimum_fare_not_nan",
      "pricing_rules_maximum_fare_not_nan",
      "pricing_additional_fees_amount_not_nan",
      "mobility_price_quotes_amount_not_nan",
      "ride_requests_suggested_price_not_nan",
      "ride_requests_final_price_not_nan",
      "driver_routes_price_per_seat_not_nan",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");
    expect(migration).not.toContain("multiplier_not_nan");

    // As tabelas nasceram da linhagem: a migration nao inventa
    // criacao de tabela nem corrige o legado sozinha.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23/24/25/26.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-mobility-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121234");
    expect(workflow).toContain("2026121235");
    expect(workflow).toContain(
      "audit-mobility-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121234");
    expect(ciScript).toContain("2026121235");
    expect(ciScript).toContain(
      "VALIDATE de mobilidade aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "10 constraints de mobilidade validadas",
    );
    expect(ciScript).toContain(
      "mobility money check migrations postgres: OK",
    );
  });

  it("checks campaigns promotions coupons classifieds money NaN in DB, audit, validate and CI (onda 28)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212360000_campaigns_promotions_coupons_classifieds_money_not_nan_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212370000_validate_campaigns_promotions_coupons_classifieds_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-campaigns-classifieds-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 10 CHECKs anti-NaN da onda 28 (2 ad_campaigns + 3
    // promotions + 1 menu_promotions + 2 coupons + 1 classifieds
    // + 1 events) nascem NOT VALID e entram na auditoria do
    // legado, no VALIDATE e no CI; nenhuma esquecida. O desconto
    // TEXT de coupons fica fora de proposito (a regex da onda 24
    // ja recusa o texto 'NaN') e os contadores inteiros de
    // promotions nao tem NaN.
    for (const constraint of [
      "ad_campaigns_budget_total_not_nan",
      "ad_campaigns_budget_spent_not_nan",
      "promotions_discount_value_not_nan",
      "promotions_min_purchase_not_nan",
      "promotions_max_discount_not_nan",
      "menu_promotions_discount_value_not_nan",
      "coupons_usos_not_nan",
      "coupons_max_usos_not_nan",
      "classifieds_price_not_nan",
      "events_price_not_nan",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");
    expect(migration).not.toContain("desconto_not_nan");

    // promotions e coupons sao drift fora da linhagem: a
    // migration falha nomeando a ausencia das duas, sem inventar
    // criacao de tabela nem corrigir o legado sozinha.
    expect(migration).toContain("public.promotions ausente");
    expect(migration).toContain("public.coupons ausente");
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23-27.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-campaigns-classifieds-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script,
    // incluindo a falha nomeando a ausencia.
    expect(workflow).toContain("2026121236");
    expect(workflow).toContain("2026121237");
    expect(workflow).toContain(
      "audit-campaigns-classifieds-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121236");
    expect(ciScript).toContain("2026121237");
    expect(ciScript).toContain(
      "migration da onda 28 aceitou banco sem coupons",
    );
    expect(ciScript).toContain(
      "VALIDATE da onda 28 aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "10 constraints da onda 28 validadas",
    );
    expect(ciScript).toContain(
      "campaigns classifieds money check migrations postgres: OK",
    );
  });

  it("checks profiles catalog analytics money in DB, audit, validate and CI (onda 29)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212420000_profiles_catalog_analytics_money_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212430000_validate_profiles_catalog_analytics_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-profiles-catalog-analytics-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 12 CHECKs da onda 29 (4 anti-NaN nas taxas de entrega,
    // que ja tinham >= 0, e 8 de dinheiro valido -- >= 0 +
    // anti-NaN -- nas tabelas que nao tinham CHECK nenhuma)
    // nascem NOT VALID e entram na auditoria do legado, no
    // VALIDATE e no CI; nenhuma esquecida.
    for (const constraint of [
      "delivery_areas_delivery_fee_not_nan",
      "delivery_areas_minimum_order_value_not_nan",
      "delivery_neighborhoods_custom_delivery_fee_not_nan",
      "delivery_neighborhoods_custom_minimum_order_not_nan",
      "gastronomy_profiles_delivery_fee_money_valid",
      "gastronomy_profiles_minimum_order_money_valid",
      "business_products_preco_money_valid",
      "business_products_preco_promocional_money_valid",
      "business_services_price_money_valid",
      "analytics_daily_metrics_total_order_value_money_valid",
      "analytics_daily_metrics_total_delivery_fees_money_valid",
      "ai_usage_log_cost_estimate_money_valid",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");
    // As tabelas sem CHECK ganham tambem o >= 0 (negativo
    // passava junto com o NaN).
    expect(migration).toContain("delivery_fee >= 0");
    expect(migration).toContain("preco >= 0");
    expect(migration).toContain("total_order_value >= 0");
    expect(migration).toContain("cost_estimate >= 0");

    // Todas as tabelas nasceram da linhagem: sem guarda de
    // ausencia, sem inventar criacao de tabela nem corrigir o
    // legado sozinha; auditoria somente-leitura.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23-28.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-profiles-catalog-analytics-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121242");
    expect(workflow).toContain("2026121243");
    expect(workflow).toContain(
      "audit-profiles-catalog-analytics-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121242");
    expect(ciScript).toContain("2026121243");
    expect(ciScript).toContain(
      "VALIDATE da onda 29 aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "12 constraints da onda 29 validadas",
    );
    expect(ciScript).toContain(
      "profiles catalog analytics money check migrations postgres: OK",
    );
  });

  it("checks delivery requests and education money in DB, audit, validate and CI (onda 30)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212440000_delivery_requests_education_money_check_constraints.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212450000_validate_delivery_requests_education_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-delivery-requests-education-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // As 3 CHECKs da onda 30 (dinheiro valido -- >= 0 +
    // anti-NaN -- nas entregas legadas, que nao tinham CHECK
    // nenhuma, e no price_from de educacao, cuja CHECK >= 0 da
    // lane de educacao nao barra NaN) nascem NOT VALID e entram
    // na auditoria do legado, no VALIDATE e no CI; nenhuma
    // esquecida.
    for (const constraint of [
      "delivery_requests_delivery_fee_money_valid",
      "delivery_requests_driver_payment_money_valid",
      "education_programs_price_from_money_valid",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    expect(migration).toContain("'NaN'::numeric");
    // Sem CHECK nenhuma, as colunas ganham tambem o >= 0
    // (negativo passava junto com o NaN).
    expect(migration).toContain("delivery_fee >= 0");
    expect(migration).toContain("driver_payment >= 0");
    expect(migration).toContain("price_from >= 0");
    // A constraint da lane de educacao tem nome proprio e nao
    // e tocada por esta migration.
    expect(migration).not.toContain(
      "education_programs_price_from_non_negative",
    );

    // As tabelas nasceram da linhagem: sem guarda de ausencia,
    // sem inventar criacao de tabela nem corrigir o legado
    // sozinha; auditoria somente-leitura.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23-29.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-delivery-requests-education-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121244");
    expect(workflow).toContain("2026121245");
    expect(workflow).toContain(
      "audit-delivery-requests-education-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121244");
    expect(ciScript).toContain("2026121245");
    expect(ciScript).toContain(
      "VALIDATE da onda 30 aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "3 constraints da onda 30 validadas",
    );
    expect(ciScript).toContain(
      "delivery requests education money check migrations postgres: OK",
    );
  });

  it("checks billing transactions amount in DB, audit, validate and CI (onda 31)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212480000_billing_transactions_amount_cents_non_negative.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212490000_validate_billing_transactions_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-billing-transactions-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // A CHECK da onda 31 (ledger de billing: amount_cents
    // inteiro nullable sem nenhuma CHECK desde o nascimento;
    // a exclusao da onda 30 tratava a coluna como ingestao
    // crua do provedor, mas o unico escritor vivo grava
    // valores calculados pelo app, sempre >= 0 ou NULL)
    // nasce NOT VALID e entra na auditoria do legado, no
    // VALIDATE e no CI; nenhuma esquecida.
    for (const constraint of [
      "billing_transactions_amount_cents_non_negative",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    // Inteiro nao tem NaN: a CHECK e so a nao-negatividade,
    // com NULL valido (cancelamento grava NULL).
    expect(migration).toContain("amount_cents >= 0");
    expect(migration).toContain("amount_cents IS NULL");

    // A tabela nasceu da linhagem: sem guarda de ausencia,
    // sem inventar criacao de tabela nem corrigir o legado
    // sozinha; auditoria somente-leitura.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");

    // VALIDATE fail-closed igual ao das ondas 8/21/23-30.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-billing-transactions-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121248");
    expect(workflow).toContain("2026121249");
    expect(workflow).toContain(
      "audit-billing-transactions-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121248");
    expect(ciScript).toContain("2026121249");
    expect(ciScript).toContain(
      "VALIDATE da onda 31 aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "1 constraint da onda 31 validada",
    );
    expect(ciScript).toContain(
      "billing transactions money check migrations postgres: OK",
    );
  });

  it("checks subscription contract snapshot JSONB price in DB, audit, validate and CI (onda 32)", () => {
    const migration = readProjectFile(
      "supabase/migrations/20261212500000_user_subscriptions_snapshot_price_cents_check.sql",
    );
    const validate = readProjectFile(
      "supabase/migrations/20261212510000_validate_user_subscriptions_snapshot_money_constraints.sql",
    );
    const audit = readProjectFile(
      "tools/supabase/audit-user-subscriptions-snapshot-money-constraints.sql",
    );
    const workflow = readProjectFile(
      ".github/workflows/money-check-migrations-postgres.yml",
    );
    const ciScript = readProjectFile(
      "tools/ci/verify-money-check-migrations-postgres.sh",
    );

    // A CHECK da onda 32 (dinheiro dentro de JSONB: o
    // contract_snapshot de user_subscriptions embute o item
    // de catalogo inteiro, inclusive
    // catalog_pricing_policy.price_cents -- a coluna de
    // origem tem CHECK desde a onda 19, mas a copia dentro
    // do snapshot nao tinha juiz nenhum, e o snapshot e o
    // registro imutavel do contrato) nasce NOT VALID e
    // entra na auditoria do legado, no VALIDATE e no CI;
    // nenhuma esquecida.
    for (const constraint of [
      "user_subscriptions_contract_snapshot_price_cents_valid",
    ]) {
      expect(migration).toContain(constraint);
      expect(migration).toContain("NOT VALID");
      expect(validate).toContain(constraint);
      expect(audit).toContain(constraint);
      expect(ciScript).toContain(constraint);
    }
    // O juiz e o jsonpath sobre o JSONB: todo price_cents
    // embutido em catalog_pricing_policy (array do embed
    // um-para-muitos ou objeto) precisa ser numero inteiro
    // >= 0; snapshot sem pricing (legado migrado) e NULL
    // seguem validos -- ausencia nunca vira valor inventado.
    expect(migration).toContain("jsonb_path_exists");
    expect(migration).toContain("catalog_pricing_policy");
    expect(migration).toContain("price_cents");
    expect(migration).toContain("@.type()");
    expect(migration).toContain(".floor()");
    expect(migration).toContain("contract_snapshot IS NULL");

    // A tabela nasceu da linhagem: sem guarda de ausencia,
    // sem inventar criacao de tabela nem corrigir o legado
    // sozinha; auditoria somente-leitura.
    expect(migration).not.toMatch(/\bCREATE TABLE\b/);
    expect(migration).not.toMatch(/\b(UPDATE|DELETE FROM)\b/);
    expect(audit).not.toMatch(
      /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE)\b/i,
    );
    expect(audit).toContain("sample_ids");
    expect(audit).toContain("jsonb_path_exists");

    // VALIDATE fail-closed igual ao das ondas 8/21/23-31.
    expect(validate).toContain("VALIDATE CONSTRAINT");
    expect(validate).toContain("convalidated");
    expect(validate).toContain(
      "audit-user-subscriptions-snapshot-money-constraints.sql",
    );
    expect(validate).toContain("linha historica viola");

    // CI prova o ciclo inteiro no mesmo workflow/script.
    expect(workflow).toContain("2026121250");
    expect(workflow).toContain("2026121251");
    expect(workflow).toContain(
      "audit-user-subscriptions-snapshot-money-constraints.sql",
    );
    expect(ciScript).toContain("2026121250");
    expect(ciScript).toContain("2026121251");
    expect(ciScript).toContain(
      "VALIDATE da onda 32 aceitou historico divergente",
    );
    expect(ciScript).toContain(
      "1 constraint da onda 32 validada",
    );
    expect(ciScript).toContain(
      "user subscriptions snapshot money check migrations postgres: OK",
    );
  });

  it("proves campaigns promotions coupons have no app-written JSONB money and freezes the audit snapshot keys (onda 33)", () => {
    const promotionsService = readProjectFile(
      "src/core/admin/services/AdminPromotionsService.ts",
    );
    const couponsService = readProjectFile(
      "src/core/admin/services/AdminCouponsService.ts",
    );
    const campaignRequestService = readProjectFile(
      "src/core/business/promotions/services/AdCampaignRequestService.ts",
    );
    const campaignAdminService = readProjectFile(
      "src/core/business/promotions/services/AdCampaignAdminService.ts",
    );
    const generatedTypes = readProjectFile(
      "src/integrations/supabase/types.generated.ts",
    );
    const campaignOperationsMigration = readProjectFile(
      "supabase/migrations/20260710010449_add_admin_ad_campaign_operations.sql",
    );

    // Auditoria da onda 33 (a superficie sugerida pela onda
    // 32: "metadata de campanhas/cupons gravado pelo app").
    // Provado por varredura: NAO existe JSONB/metadata de
    // dinheiro gravado pelo app em campanhas, promocoes ou
    // cupons -- as ondas 22/24 julgaram as colunas e as
    // leituras, e o conteudo JSONB simplesmente nao existe
    // nessas superficies. Inventar juiz pra chave inexistente
    // seria inventar contrato (doutrina das ondas 22/24/32);
    // esta trava congela o fato provado: se um dia uma
    // escrita de metadata/JSONB nascer nessas superficies,
    // a trava quebra e a onda que a criar nasce obrigada a
    // julgar o conteudo na escrita.

    // 1. Nenhuma superficie de escrita do app do dominio
    // grava metadata (nem referencia a tabela de auditoria
    // de campanhas, cujo unico escritor e o trigger).
    for (const surface of [
      promotionsService,
      couponsService,
      campaignRequestService,
      campaignAdminService,
    ]) {
      expect(surface).not.toContain("metadata");
      expect(surface).not.toContain("ad_campaign_admin_actions");
    }

    // 2. Os contratos das tabelas do dominio nao tem coluna
    // JSONB: o Row de coupons e o de ad_campaigns nos tipos
    // gerados nao declaram metadata nem campo Json.
    for (const table of ["coupons", "ad_campaigns"]) {
      const tableStart = generatedTypes.indexOf(`      ${table}: {`);
      expect(tableStart).toBeGreaterThan(-1);
      const rowStart = generatedTypes.indexOf("Row: {", tableStart);
      const rowEnd = generatedTypes.indexOf("Insert:", rowStart);
      const rowBlock = generatedTypes.slice(rowStart, rowEnd);
      expect(rowBlock).not.toContain("metadata");
      expect(rowBlock).not.toContain(": Json");
    }

    // 3. O unico JSONB do dominio de campanhas e o snapshot
    // da auditoria administrativa
    // (ad_campaign_admin_actions.previous_state/next_state/
    // metadata), gravado SO pelo trigger
    // private.audit_ad_campaign_admin_change -- o conjunto
    // de chaves esta congelado e nenhuma chave e de
    // dinheiro: estado administrativo (status/revisao/
    // cobranca-status/prioridade/aprovacao/motivo) e origem
    // (source/placement_key). Se uma chave de dinheiro
    // (budget/price/amount/discount/fee/total) entrar no
    // snapshot, esta trava quebra e a chave nasce obrigada
    // a ter juiz.
    const triggerStart = campaignOperationsMigration.indexOf(
      "INSERT INTO public.ad_campaign_admin_actions",
    );
    expect(triggerStart).toBeGreaterThan(-1);
    const triggerEnd = campaignOperationsMigration.indexOf(
      "RETURN NEW;",
      triggerStart,
    );
    const snapshotBlock = campaignOperationsMigration.slice(
      triggerStart,
      triggerEnd,
    );
    const snapshotKeys = [
      ...new Set(
        [...snapshotBlock.matchAll(/'([a-z_]+)',/g)].map(
          (match) => match[1],
        ),
      ),
    ].sort();
    expect(snapshotKeys).toEqual([
      "approved_at",
      "approved_by_profile_id",
      "billing_status",
      "placement_key",
      "priority",
      "rejection_reason",
      "review_status",
      "source",
      "status",
    ]);
  });
});
