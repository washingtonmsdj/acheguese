import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA10_MIGRATION =
  "supabase/migrations/20261212410000_delivery_failure_required_fields_gate.sql";
const BASE_G70_MIGRATION =
  "supabase/migrations/20260916113602_restore_atomic_delivery_completion_with_server_owned_price.sql";
const WRAPPER_MIGRATION =
  "supabase/migrations/20260916233125_remove_mobility_delivery_final_price_compat.sql";
const CANONICAL_TRANSITION_MIGRATION =
  "supabase/migrations/20260916093913_persist_mobility_cancellation_reason.sql";

const onda10 = read(ONDA10_MIGRATION);
const baseG70 = read(BASE_G70_MIGRATION);
const wrapper = read(WRAPPER_MIGRATION);
const canonicalTransition = read(CANONICAL_TRANSITION_MIGRATION);

const sliceFn = (sql: string, start: string, end: string) =>
  sql.slice(sql.indexOf(start), sql.indexOf(end, sql.indexOf(start)));

const baseOnda10 = sliceFn(
  onda10,
  "CREATE OR REPLACE FUNCTION private.mobility_transition_delivery_state_atomic_base_g70(",
  "REVOKE ALL ON FUNCTION private.mobility_transition_delivery_state_atomic_base_g70(",
);
const baseAnterior = sliceFn(
  baseG70,
  "CREATE OR REPLACE FUNCTION private.mobility_transition_delivery_state_atomic_base_g70(",
  "REVOKE ALL ON FUNCTION private.mobility_transition_delivery_state_atomic_base_g70(",
);

const definitionsOf = (signature: string) =>
  readdirSync(resolve(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) =>
      read(`supabase/migrations/${name}`).includes(
        `CREATE OR REPLACE FUNCTION ${signature}`,
      ),
    );

describe("delivery transition consistency (motoboy onda 10)", () => {
  it("a definicao vigente da base de entrega e a da onda 10", () => {
    expect(
      definitionsOf(
        "private.mobility_transition_delivery_state_atomic_base_g70(",
      ),
    ).toEqual([
      "20260916113602_restore_atomic_delivery_completion_with_server_owned_price.sql",
      "20261212410000_delivery_failure_required_fields_gate.sql",
    ]);
  });

  it("a base anterior deixava NULL atravessar os guardas de conjunto (o buraco)", () => {
    // Em PL/pgSQL, NULL NOT IN (...) resulta NULL e o IF nao dispara:
    // os tres campos obrigatorios do fail_delivery nasciam sem portao
    // de presenca na base -- reason/destination nao tinham portao em
    // nenhuma camada SQL (o wrapper so garante holder/status).
    expect(baseAnterior).toContain("IF v_failure_reason NOT IN (");
    expect(baseAnterior).toContain("IF v_item_destination NOT IN (");
    expect(baseAnterior).not.toContain("v_failure_reason IS NULL");
    expect(baseAnterior).not.toContain("v_item_destination IS NULL");
    expect(baseAnterior).not.toContain("v_item_holder IS NULL");
  });

  it("os tres campos obrigatorios do fail_delivery tem portao de presenca", () => {
    expect(baseOnda10).toContain(
      "IF v_failure_reason IS NULL OR v_failure_reason NOT IN (",
    );
    expect(baseOnda10).toContain(
      "IF v_item_destination IS NULL OR v_item_destination NOT IN (",
    );
    expect(baseOnda10).toContain(
      "IF v_item_holder IS NULL OR v_item_holder NOT IN ('driver','sender','other_driver','hub') THEN",
    );
    // Os conjuntos validos seguem os mesmos da base anterior
    for (const fragment of [
      "'recipient_unavailable','address_not_found','address_inaccessible'",
      "'return_to_sender','handoff_to_another_driver','awaiting_manual_resolution'",
      "'pending','in_progress','resolved','escalated'",
    ]) {
      expect(baseOnda10).toContain(fragment);
      expect(baseAnterior).toContain(fragment);
    }
  });

  it("confirm_delivery segue delegando o fechamento terminal a transicao canonica", () => {
    // O wrapper encadeia delivered -> completed na mesma transacao; e
    // a transicao canonica que fecha ofertas/dispatch/disponibilidade
    expect(wrapper).toContain(
      "public.mobility_transition_ride_state_atomic(",
    );
    expect(wrapper).toContain("'delivered',\n    'completed',");
    for (const fragment of [
      "UPDATE public.ride_offers offer",
      "UPDATE public.ride_dispatch_audit dispatch",
      "busy_since = NULL",
      "active_ride_id = NULL",
    ]) {
      expect(canonicalTransition).toContain(fragment);
    }
    expect(canonicalTransition).toContain(
      "'completed',\n    'cancelled_by_passenger',\n    'cancelled_by_driver',\n    'expired',\n    'failed'",
    );
  });

  it("failed_delivery segue nao-terminal por desenho (custodia com o motorista)", () => {
    // A maquina canonica tira a corrida de failed_delivery para
    // cancelled_by_driver/failed -- o fechamento terminal ocorre la.
    // A base nao libera o motorista na falha: o item segue com ele.
    expect(canonicalTransition).toContain(
      "WHEN 'failed_delivery' THEN p_to_state IN ('cancelled_by_driver', 'failed')",
    );
    expect(baseOnda10).not.toContain("driver_availability");
    // O wrapper continua forcando a custodia inicial com o motorista
    expect(wrapper).toContain(
      "IS DISTINCT FROM 'driver' THEN",
    );
    expect(wrapper).toContain(
      "initial failed delivery custody must remain with driver",
    );
  });

  it("preserva autoridade, comandos e o ERRCODE vigente da base", () => {
    expect(onda10).toContain(
      "GRANT EXECUTE ON FUNCTION private.mobility_transition_delivery_state_atomic_base_g70(",
    );
    expect(onda10).toContain("TO service_role;");
    for (const fragment of [
      "WHEN 'confirm_pickup' THEN 'pickup_confirmed'",
      "WHEN 'confirm_delivery' THEN 'delivered'",
      "WHEN 'fail_delivery' THEN 'failed_delivery'",
      "delivery command requires motoboy ride",
      "INSERT INTO public.ride_state_audit",
    ]) {
      expect(baseOnda10).toContain(fragment);
    }
    // ERRCODE do guarda de estado segue o vigente pos-004538 (P0001)
    expect(baseOnda10).toContain(
      "RAISE EXCEPTION 'ride state changed during delivery command' USING ERRCODE = 'P0001';",
    );
    expect(baseOnda10).not.toContain("ERRCODE = '40001'");
  });
});
