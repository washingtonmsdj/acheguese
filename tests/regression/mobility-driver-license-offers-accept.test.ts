import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA8_MIGRATION =
  "supabase/migrations/20261212663000_driver_license_expiry_offers_accept.sql";
const G10_MIGRATION =
  "supabase/migrations/20260909163814_broker_driver_offer_read_model_g10.sql";
const G6_MIGRATION =
  "supabase/migrations/20260909125837_harden_atomic_mobility_dispatch_authority_g6.sql";
const G7_MIGRATION =
  "supabase/migrations/20260909145813_preserve_requester_pin_on_driver_requirement_g7.sql";

const onda8 = read(ONDA8_MIGRATION);
const g10 = read(G10_MIGRATION);
const g6 = read(G6_MIGRATION);
const g7 = read(G7_MIGRATION);

const sliceFn = (sql: string, start: string, end: string) =>
  sql.slice(sql.indexOf(start), sql.indexOf(end, sql.indexOf(start)));

const offersFunction = sliceFn(
  onda8,
  "CREATE OR REPLACE FUNCTION public.mobility_list_driver_offers(",
  "REVOKE ALL ON FUNCTION public.mobility_list_driver_offers(",
);
const acceptFunction = sliceFn(
  onda8,
  "CREATE OR REPLACE FUNCTION public.accept_ride_atomic(",
  "REVOKE ALL ON FUNCTION public.accept_ride_atomic(",
);
const offerAtomicFunction = sliceFn(
  onda8,
  "CREATE OR REPLACE FUNCTION public.mobility_offer_driver_atomic(",
  "REVOKE ALL ON FUNCTION public.mobility_offer_driver_atomic(",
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

describe("driver license expiry offers and atomic accept (motoboy onda 8)", () => {
  it("a definicao vigente das ofertas e a da onda 8 e confere a validade", () => {
    expect(
      definitionsOf("public.mobility_list_driver_offers("),
    ).toEqual([G10_MIGRATION.split("/").pop(), ONDA8_MIGRATION.split("/").pop()]);
    // A G10 nao conferia a validade: e o buraco que esta onda fecha
    expect(g10).not.toContain("license_expiry");
    expect(offersFunction).toContain(
      "AND driver.license_expiry IS NOT NULL",
    );
    expect(offersFunction).toContain(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
  });

  it("nas ofertas o filtro mora junto dos filtros de elegibilidade do motorista", () => {
    const verified = offersFunction.indexOf("AND driver.is_verified = true");
    const subscription = offersFunction.indexOf(
      "AND driver.subscription_active = true",
    );
    const license = offersFunction.indexOf(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
    const online = offersFunction.indexOf("AND availability.is_online = true");

    expect(verified).toBeGreaterThan(-1);
    expect(verified).toBeLessThan(subscription);
    expect(subscription).toBeLessThan(license);
    expect(license).toBeLessThan(online);
    // A validade nao vaza na resposta das ofertas (privacidade, G81)
    const resultBlock = offersFunction.slice(
      offersFunction.indexOf("jsonb_build_object("),
    );
    expect(resultBlock).not.toContain("license_expiry");
    // ACL intacta: so service_role executa
    expect(onda8).toContain(
      "GRANT EXECUTE ON FUNCTION public.mobility_list_driver_offers(",
    );
  });

  it("a primitiva atomica do aceite confere a validade na elegibilidade", () => {
    const definitions = definitionsOf("public.accept_ride_atomic(");
    expect(definitions[definitions.length - 1]).toBe(
      ONDA8_MIGRATION.split("/").pop(),
    );
    expect(definitions).toContain(G6_MIGRATION.split("/").pop());
    // A definicao vigente ate a onda 7 (G6) nao conferia a validade
    const g6Accept = sliceFn(
      g6,
      "CREATE OR REPLACE FUNCTION public.accept_ride_atomic(",
      "REVOKE ALL ON FUNCTION public.accept_ride_atomic(",
    );
    expect(g6Accept).not.toContain("license_expiry");
    expect(acceptFunction).toContain(
      "AND driver.license_expiry IS NOT NULL",
    );
    expect(acceptFunction).toContain(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
    // O filtro esta dentro do bloco de elegibilidade (EXISTS), entre
    // assinatura e disponibilidade
    const subscription = acceptFunction.indexOf(
      "AND driver.subscription_active = true",
    );
    const license = acceptFunction.indexOf(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
    const online = acceptFunction.indexOf(
      "AND availability.is_online = true",
    );
    expect(subscription).toBeGreaterThan(-1);
    expect(subscription).toBeLessThan(license);
    expect(license).toBeLessThan(online);
    // Sem elegibilidade, o aceite segue recusado como not_eligible
    expect(acceptFunction).toContain("'reason', 'not_eligible'");
  });

  it("o wrapper G7 segue delegando para a primitiva corrigida", () => {
    expect(g7).toContain("SELECT public.accept_ride_atomic(");
    expect(g7).not.toContain("license_expiry");
  });

  it("o auto-dispatch (offer_driver_atomic) tambem confere a validade", () => {
    const definitions = definitionsOf(
      "public.mobility_offer_driver_atomic(",
    );
    expect(definitions[definitions.length - 1]).toBe(
      ONDA8_MIGRATION.split("/").pop(),
    );
    expect(offerAtomicFunction).toContain(
      "AND driver.license_expiry IS NOT NULL",
    );
    expect(offerAtomicFunction).toContain(
      "AND driver.license_expiry >= CURRENT_DATE",
    );
    const g6Offer = sliceFn(
      g6,
      "CREATE OR REPLACE FUNCTION public.mobility_offer_driver_atomic(",
      "REVOKE ALL ON FUNCTION public.mobility_offer_driver_atomic(",
    );
    expect(g6Offer).not.toContain("license_expiry");
  });
});
