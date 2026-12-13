import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA12_MIGRATION =
  "supabase/migrations/20261212665000_comparison_presence_guards_mobility_functions.sql";
const ONDA11_MIGRATION =
  "supabase/migrations/20261212664000_null_presence_guards_mobility_functions.sql";
const ONDA10_MIGRATION =
  "supabase/migrations/20261212410000_delivery_failure_required_fields_gate.sql";
const ONDA8_MIGRATION =
  "supabase/migrations/20261212663000_driver_license_expiry_offers_accept.sql";
const ONDA7_MIGRATION =
  "supabase/migrations/20261212662000_driver_license_expiry_available_board.sql";
const ONDA3_MIGRATION =
  "supabase/migrations/20261212661000_driver_document_verification_gate.sql";
const ONDA2_MIGRATION =
  "supabase/migrations/20261212660000_driver_registration_server_validation.sql";
const G8_MIGRATION =
  "supabase/migrations/20260909162108_harden_driver_availability_authority_g8.sql";
const G9_MIGRATION =
  "supabase/migrations/20260909162552_broker_driver_location_writes_g9.sql";
const QUOTES_MIGRATION =
  "supabase/migrations/20260916101202_server_owned_mobility_price_quotes.sql";
const QUOTES_ENFORCE_MIGRATION =
  "supabase/migrations/20260916102110_enforce_server_owned_mobility_quotes.sql";

const onda12 = read(ONDA12_MIGRATION);
const onda11 = read(ONDA11_MIGRATION);
const g8 = read(G8_MIGRATION);
const board = read(ONDA7_MIGRATION);
const quotes = read(QUOTES_MIGRATION);

const sliceFn = (sql: string, start: string, end: string) =>
  sql.slice(sql.indexOf(start), sql.indexOf(end, sql.indexOf(start)));

const blockOf = (sql: string, signature: string) =>
  sliceFn(sql, `FUNCTION ${signature}`, "TO service_role;");

const definitionsOf = (signature: string) =>
  readdirSync(resolve(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) =>
      read(`supabase/migrations/${name}`).includes(
        `CREATE OR REPLACE FUNCTION ${signature}`,
      ),
    );

describe("comparison presence guards (motoboy onda 12)", () => {
  it("as definicoes vigentes das 3 funcoes sao as da onda 12", () => {
    expect(
      definitionsOf("public.mobility_reconcile_stale_driver_availability("),
    ).toEqual([
      "20260909162108_harden_driver_availability_authority_g8.sql",
      "20261212665000_comparison_presence_guards_mobility_functions.sql",
    ]);
    expect(
      definitionsOf("public.mobility_find_available_drivers_for_ride("),
    ).toEqual([
      "20260909165308_broker_available_driver_discovery_g11.sql",
      "20261212662000_driver_license_expiry_available_board.sql",
      "20261212665000_comparison_presence_guards_mobility_functions.sql",
    ]);
    expect(definitionsOf("public.mobility_issue_price_quote(")).toEqual([
      "20260916101202_server_owned_mobility_price_quotes.sql",
      "20261212665000_comparison_presence_guards_mobility_functions.sql",
    ]);
  });

  it("as definicoes anteriores deixavam NULL atravessar os guardas de faixa (o buraco)", () => {
    // NULL < 1, NULL > 1440 e NULL NOT BETWEEN resultam NULL e o IF nao
    // dispara. Sem portao de presenca:
    // - reconcile: limiar NULL virava cutoff NULL e sucesso com zeros;
    // - find_available: limite NULL virava LIMIT NULL (sem limite);
    // - issue_price_quote: coordenada NULL atravessava a validacao
    //   declarada e so morria no NOT NULL da coluna da quote.
    const reconcileAnterior = blockOf(
      g8,
      "public.mobility_reconcile_stale_driver_availability(",
    );
    expect(reconcileAnterior).toContain(
      "IF p_threshold_minutes < 1 OR p_threshold_minutes > 1440 THEN",
    );
    expect(reconcileAnterior).not.toContain("p_threshold_minutes IS NULL");

    const findAnterior = blockOf(
      board,
      "public.mobility_find_available_drivers_for_ride(",
    );
    expect(findAnterior).toContain("IF p_limit NOT BETWEEN 1 AND 100 THEN");
    expect(findAnterior).not.toContain("p_limit IS NULL OR");
    // O raio da mesma funcao ja tinha o portao: so o limite estava nu
    expect(findAnterior).toContain(
      "IF p_radius_km IS NULL OR p_radius_km <= 0 OR p_radius_km > 100 THEN",
    );
    expect(findAnterior).toContain("LIMIT p_limit");

    const issueAnterior = blockOf(quotes, "public.mobility_issue_price_quote(");
    expect(issueAnterior).toContain("OR p_origin_lat NOT BETWEEN -90 AND 90");
    expect(issueAnterior).toContain(
      "OR p_destination_lat NOT BETWEEN -90 AND 90",
    );
    expect(issueAnterior).toContain("OR p_origin_lng NOT BETWEEN -180 AND 180");
    expect(issueAnterior).toContain(
      "OR p_destination_lng NOT BETWEEN -180 AND 180",
    );
    expect(issueAnterior).not.toContain("p_origin_lat IS NULL");
    // Na mesma condicao, distancia e duracao ja tinham o portao
    expect(issueAnterior).toContain(
      "OR p_distance_meters IS NULL OR p_distance_meters <= 0",
    );
    expect(issueAnterior).toContain(
      "OR p_duration_seconds IS NULL OR p_duration_seconds <= 0",
    );
  });

  it("os 6 guardas da onda 12 tem portao de presenca", () => {
    const reconcile = blockOf(
      onda12,
      "public.mobility_reconcile_stale_driver_availability(",
    );
    expect(reconcile).toContain(
      "IF p_threshold_minutes IS NULL OR p_threshold_minutes < 1 OR p_threshold_minutes > 1440 THEN",
    );

    const find = blockOf(
      onda12,
      "public.mobility_find_available_drivers_for_ride(",
    );
    expect(find).toContain(
      "IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN",
    );
    // O filtro de CNH da onda 7 segue intacto na republicacao
    expect(find).toContain("AND driver.license_expiry IS NOT NULL");
    expect(find).toContain("AND driver.license_expiry >= CURRENT_DATE");

    const issue = blockOf(onda12, "public.mobility_issue_price_quote(");
    expect(issue).toContain(
      "OR p_origin_lat IS NULL OR p_origin_lat NOT BETWEEN -90 AND 90",
    );
    expect(issue).toContain(
      "OR p_destination_lat IS NULL OR p_destination_lat NOT BETWEEN -90 AND 90",
    );
    expect(issue).toContain(
      "OR p_origin_lng IS NULL OR p_origin_lng NOT BETWEEN -180 AND 180",
    );
    expect(issue).toContain(
      "OR p_destination_lng IS NULL OR p_destination_lng NOT BETWEEN -180 AND 180",
    );
  });

  it("os blocos republicados sao as vigentes fora os guardas (diff mecanico)", () => {
    const reverts: Array<[string, string]> = [
      [
        "IF p_threshold_minutes IS NULL OR p_threshold_minutes < 1",
        "IF p_threshold_minutes < 1",
      ],
      ["IF p_limit IS NULL OR p_limit NOT BETWEEN", "IF p_limit NOT BETWEEN"],
      [
        "OR p_origin_lat IS NULL OR p_origin_lat NOT BETWEEN",
        "OR p_origin_lat NOT BETWEEN",
      ],
      [
        "OR p_destination_lat IS NULL OR p_destination_lat NOT BETWEEN",
        "OR p_destination_lat NOT BETWEEN",
      ],
      [
        "OR p_origin_lng IS NULL OR p_origin_lng NOT BETWEEN",
        "OR p_origin_lng NOT BETWEEN",
      ],
      [
        "OR p_destination_lng IS NULL OR p_destination_lng NOT BETWEEN",
        "OR p_destination_lng NOT BETWEEN",
      ],
    ];
    const revert = (block: string) =>
      reverts.reduce((acc, [from, to]) => acc.split(from).join(to), block);

    expect(
      revert(
        blockOf(onda12, "public.mobility_reconcile_stale_driver_availability("),
      ),
    ).toBe(
      blockOf(g8, "public.mobility_reconcile_stale_driver_availability("),
    );
    expect(
      revert(blockOf(onda12, "public.mobility_find_available_drivers_for_ride(")),
    ).toBe(blockOf(board, "public.mobility_find_available_drivers_for_ride("));
    expect(revert(blockOf(onda12, "public.mobility_issue_price_quote("))).toBe(
      blockOf(quotes, "public.mobility_issue_price_quote("),
    );
  });

  it("auditados e limpos: update_driver_location (G9) ja nasceu com o desenho correto", () => {
    const g9 = read(G9_MIGRATION);
    expect(g9).toContain("IF p_lat IS NULL");
    expect(g9).toContain("OR p_lng IS NULL");
    expect(g9).toContain("OR NOT (p_lat BETWEEN -90 AND 90)");
    expect(g9).toContain("IF p_accuracy IS NOT NULL");
    expect(g9).toContain("NOT (p_accuracy BETWEEN 0 AND 100000)");
  });

  it("auditados e limpos: precos de ofertas, tentativa e assentos ja tem portao", () => {
    const offers = blockOf(onda11, "public.mobility_list_driver_offers(");
    expect(offers).toContain(
      "IF p_min_price IS NOT NULL AND p_min_price < 0 THEN",
    );
    expect(offers).toContain("AND p_max_price IS NOT NULL");
    expect(offers).toContain("AND p_min_price > p_max_price");

    const offer = blockOf(
      read(ONDA8_MIGRATION),
      "public.mobility_offer_driver_atomic(",
    );
    expect(offer).toContain(
      "IF p_attempt_number IS NULL OR p_attempt_number < 1 THEN",
    );

    const createRide = read(QUOTES_ENFORCE_MIGRATION);
    expect(createRide).toContain(
      "IF p_available_seats IS NULL OR p_available_seats < 1 OR p_available_seats > 8 THEN",
    );

    const availability = blockOf(
      onda11,
      "public.mobility_update_driver_availability(",
    );
    expect(availability).toContain("IF p_lat IS NULL OR p_lng IS NULL");
    expect(availability).toContain("OR p_lat < -90 OR p_lat > 90");
  });

  it("auditados e limpos: TTL da quote e provado presente antes da comparacao", () => {
    const gate = quotes.indexOf(
      "IF v_quote_ttl_text IS NULL OR v_quote_ttl_text !~ '^[0-9]+$' THEN",
    );
    const cast = quotes.indexOf(
      "v_quote_ttl_seconds := v_quote_ttl_text::integer;",
    );
    const compare = quotes.indexOf(
      "IF v_quote_ttl_seconds < 30 OR v_quote_ttl_seconds > 1800 THEN",
    );
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(cast);
    expect(cast).toBeLessThan(compare);
  });

  it("auditados e limpos: validador de identidade compara so depois dos portoes de formato", () => {
    const reg = read(ONDA2_MIGRATION);
    const expiryGate = reg.indexOf(
      "IF COALESCE(p_license_expiry, '') !~ '^\\d{4}-\\d{2}-\\d{2}$' THEN",
    );
    const expiryCompare = reg.indexOf("IF v_expiry < CURRENT_DATE THEN");
    expect(expiryGate).toBeGreaterThan(-1);
    expect(expiryGate).toBeLessThan(expiryCompare);

    const yearGate = reg.indexOf(
      "IF COALESCE(p_vehicle_year, '') !~ '^\\d{1,4}$' THEN",
    );
    const yearCompare = reg.indexOf("IF v_year < 2000");
    expect(yearGate).toBeGreaterThan(-1);
    expect(yearGate).toBeLessThan(yearCompare);

    // update_owned_driver_data: coordenadas e ano so comparados dentro
    // dos ramos que exigem jsonb_typeof = 'number'
    const latType = reg.indexOf(
      "pg_catalog.jsonb_typeof(p_updates->'current_location'->'lat') = 'number'",
    );
    const latCompare = reg.indexOf(
      "IF v_lat < -90 OR v_lat > 90 OR v_lng < -180 OR v_lng > 180 THEN",
    );
    expect(latType).toBeGreaterThan(-1);
    expect(latType).toBeLessThan(latCompare);
    expect(reg).toContain(
      "AND pg_catalog.jsonb_typeof(p_updates->'vehicle_year') = 'number'",
    );
  });

  it("auditados e limpos: moderacao, resumos e base g70 normalizam antes de comparar", () => {
    const moderation = read(ONDA3_MIGRATION);
    expect(moderation).toContain(
      "v_metadata jsonb := COALESCE(p_metadata, '{}'::jsonb)",
    );
    expect(moderation).toContain(
      "IF v_reason IS NOT NULL AND pg_catalog.char_length(v_reason) > 1000 THEN",
    );

    const summaries = sliceFn(
      board,
      "CREATE OR REPLACE FUNCTION public.get_driver_dispatch_summaries(",
      "TO authenticated;",
    );
    expect(summaries).toContain(
      "IF COALESCE(array_length(p_profile_ids, 1), 0) > 100 THEN",
    );

    const g70 = read(ONDA10_MIGRATION);
    expect(g70).toContain(
      "COALESCE(pg_catalog.length(NULLIF(pg_catalog.btrim(p_proof_of_delivery->>'photo_url'), '')), 0) > 2048",
    );
    expect(g70).toContain(
      "pg_catalog.jsonb_typeof(p_failed_delivery_metadata->'attempt_number') <> 'number'",
    );
  });
});
