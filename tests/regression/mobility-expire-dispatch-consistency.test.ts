import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA9_MIGRATION =
  "supabase/migrations/20261212400000_expire_dispatch_terminal_consistency.sql";
const G6_EXPIRE_MIGRATION =
  "supabase/migrations/20260909132916_release_driver_on_atomic_dispatch_expiration_g6.sql";
const CANONICAL_TRANSITION_MIGRATION =
  "supabase/migrations/20260916093913_persist_mobility_cancellation_reason.sql";

const onda9 = read(ONDA9_MIGRATION);
const g6Expire = read(G6_EXPIRE_MIGRATION);
const canonicalTransition = read(CANONICAL_TRANSITION_MIGRATION);

const sliceFn = (sql: string, start: string, end: string) =>
  sql.slice(sql.indexOf(start), sql.indexOf(end, sql.indexOf(start)));

const expireOnda9 = sliceFn(
  onda9,
  "CREATE OR REPLACE FUNCTION public.mobility_expire_dispatch_atomic(",
  "REVOKE ALL ON FUNCTION public.mobility_expire_dispatch_atomic(",
);
const expireG6 = sliceFn(
  g6Expire,
  "CREATE OR REPLACE FUNCTION public.mobility_expire_dispatch_atomic(",
  "REVOKE ALL ON FUNCTION public.mobility_expire_dispatch_atomic(",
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

describe("expire dispatch terminal consistency (motoboy onda 9)", () => {
  it("a definicao vigente do expire e a da onda 9", () => {
    expect(
      definitionsOf("public.mobility_expire_dispatch_atomic("),
    ).toEqual([
      "20260909125837_harden_atomic_mobility_dispatch_authority_g6.sql",
      "20260909132916_release_driver_on_atomic_dispatch_expiration_g6.sql",
      "20261212400000_expire_dispatch_terminal_consistency.sql",
    ]);
  });

  it("o expire anterior nao fechava o agregado terminal (o buraco)", () => {
    // A definicao vigente ate a onda 8 nao tocava ride_offers nem
    // busy_since, e so marcava timeout na ultima pendente do atribuido
    expect(expireG6).not.toContain("ride_offers");
    expect(expireG6).not.toContain("busy_since");
    expect(expireG6).toContain("ORDER BY latest.created_at DESC");
    expect(expireG6).toContain(
      "IF v_ride.status = 'driver_assigned' AND v_ride.driver_profile_id IS NOT NULL THEN",
    );
  });

  it("cancela as ofertas abertas da corrida, como a transicao canonica (G18)", () => {
    expect(expireOnda9).toContain("UPDATE public.ride_offers offer");
    expect(expireOnda9).toContain(
      "AND offer.status IN ('pending', 'sent')",
    );
    expect(expireOnda9).toContain("status = 'cancelled'");
    expect(canonicalTransition).toContain("UPDATE public.ride_offers offer");
  });

  it("marca timeout em TODAS as dispatch pendentes da corrida, sem recorte por motorista", () => {
    expect(expireOnda9).toContain("UPDATE public.ride_dispatch_audit dispatch");
    expect(expireOnda9).toContain("SET status = 'timeout'");
    expect(expireOnda9).toContain(
      "WHERE dispatch.ride_id = p_ride_id\n    AND dispatch.status = 'pending'",
    );
    // O recorte "ultima pendente do motorista atribuido" nao volta
    expect(expireOnda9).not.toContain("ORDER BY latest.created_at DESC");
    expect(expireOnda9).not.toContain("latest.driver_profile_id");
  });

  it("libera o motorista pelo invariante canonico de localizacao fresca (G19B)", () => {
    for (const fragment of [
      "availability.current_lat IS NOT NULL",
      "availability.current_lng IS NOT NULL",
      "availability.last_location_update >= v_now - interval '5 minutes'",
      "busy_since = NULL",
      "active_ride_id = NULL",
      "active_ride_mode = NULL",
    ]) {
      expect(expireOnda9).toContain(fragment);
      // O fragmento e o mesmo da transicao canonica vigente (SSOT)
      expect(canonicalTransition).toContain(fragment);
    }
    // A liberacao simplista da G6 nao volta
    expect(expireOnda9).not.toContain(
      "is_available = CASE WHEN availability.is_online THEN true ELSE false END",
    );
  });

  it("preserva autoridade, estados de origem, retorno e auditoria do expire", () => {
    expect(expireOnda9).toContain(
      "IF v_ride.status NOT IN ('searching_driver', 'driver_assigned') THEN",
    );
    expect(expireOnda9).toContain("'reason', 'state_changed'");
    expect(expireOnda9).toContain("'reason', 'expired'");
    expect(expireOnda9).toContain("INSERT INTO public.ride_state_audit");
    expect(expireOnda9).toContain("'expired',\n    'system',");
    expect(onda9).toContain(
      "GRANT EXECUTE ON FUNCTION public.mobility_expire_dispatch_atomic(uuid, text)\n  TO service_role;",
    );
  });
});
