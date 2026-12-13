import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA11_MIGRATION =
  "supabase/migrations/20261212664000_null_presence_guards_mobility_functions.sql";
const ONDA8_MIGRATION =
  "supabase/migrations/20261212663000_driver_license_expiry_offers_accept.sql";
const CREATE_MIGRATION =
  "supabase/migrations/20260916104609_require_explicit_mobility_quote_id.sql";
const G8_MIGRATION =
  "supabase/migrations/20260909162108_harden_driver_availability_authority_g8.sql";
const G16_MIGRATION =
  "supabase/migrations/20260909181245_harden_failed_delivery_resolution_authority_g16.sql";
const REGISTRATION_MIGRATION =
  "supabase/migrations/20261212660000_driver_registration_server_validation.sql";
const QUOTES_MIGRATION =
  "supabase/migrations/20260916102110_enforce_server_owned_mobility_quotes.sql";

const onda11 = read(ONDA11_MIGRATION);
const onda8 = read(ONDA8_MIGRATION);
const createSrc = read(CREATE_MIGRATION);
const g8 = read(G8_MIGRATION);

const sliceFn = (sql: string, start: string, end: string) =>
  sql.slice(sql.indexOf(start), sql.indexOf(end, sql.indexOf(start)));

const blockOf = (sql: string, signature: string) =>
  sliceFn(sql, `FUNCTION ${signature}`, "TO service_role;");

const definitionsOf = (signature: string) =>
  readdirSync(resolve(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) =>
      read(`supabase/migrations/${name}`).includes(`FUNCTION ${signature}`),
    );

describe("null presence guards (motoboy onda 11)", () => {
  it("as definicoes vigentes das 4 funcoes sao as da onda 11", () => {
    expect(definitionsOf("public.mobility_list_driver_offers(")).toEqual([
      "20260909163814_broker_driver_offer_read_model_g10.sql",
      "20261212663000_driver_license_expiry_offers_accept.sql",
      "20261212664000_null_presence_guards_mobility_functions.sql",
    ]);
    expect(definitionsOf("public.accept_ride_atomic(")).toEqual([
      "20260521120000_create_accept_ride_atomic_rpc.sql",
      "20260605100000_harden_exposed_rpc_authorization.sql",
      "20260707224108_route_mobility_accept_ride_through_edge_function.sql",
      "20260909125837_harden_atomic_mobility_dispatch_authority_g6.sql",
      "20261212663000_driver_license_expiry_offers_accept.sql",
      "20261212664000_null_presence_guards_mobility_functions.sql",
    ]);
    expect(definitionsOf("public.mobility_create_delivery_atomic(")).toEqual([
      "20260909140626_add_atomic_mobility_creation_commands_g6.sql",
      "20260909142653_fix_atomic_mobility_creation_audit_initial_state_g6.sql",
      "20260909145145_harden_operational_pin_protocol_g7.sql",
      "20260916091805_remove_provisional_mobility_fare_floor.sql",
      "20260916102110_enforce_server_owned_mobility_quotes.sql",
      "20260916104609_require_explicit_mobility_quote_id.sql",
      "20261212664000_null_presence_guards_mobility_functions.sql",
    ]);
    expect(definitionsOf("public.mobility_update_driver_availability(")).toEqual([
      "20260909162108_harden_driver_availability_authority_g8.sql",
      "20261212664000_null_presence_guards_mobility_functions.sql",
    ]);
  });

  it("as definicoes anteriores deixavam NULL atravessar os guardas (o buraco)", () => {
    // NULL NOT IN (...) resulta NULL e o IF nao dispara; NULL NOT BETWEEN
    // idem. Sem portao de presenca:
    // - accept: estrategia NULL caia no ramo de quadro aberto e aceitava;
    // - list_offers: limite NULL virava LIMIT NULL (sem limite);
    // - create_delivery: origem NULL nascia sem source_type/source_id;
    // - availability: acao NULL caia no ELSE (heartbeat) com success=true.
    const listAnterior = blockOf(onda8, "public.mobility_list_driver_offers(");
    expect(listAnterior).toContain(
      "IF p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN",
    );
    expect(listAnterior).toContain("IF p_limit NOT BETWEEN 1 AND 50 THEN");
    expect(listAnterior).not.toContain("p_strategy IS NULL");
    expect(listAnterior).not.toContain("p_limit IS NULL OR");

    const acceptAnterior = blockOf(onda8, "public.accept_ride_atomic(");
    expect(acceptAnterior).toContain(
      "IF p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN",
    );
    expect(acceptAnterior).not.toContain("p_strategy IS NULL");

    const createAnterior = blockOf(
      createSrc,
      "public.mobility_create_delivery_atomic(",
    );
    expect(createAnterior).toContain(
      "IF p_source_type NOT IN ('passenger','business','gastronomy','service') THEN",
    );
    expect(createAnterior).toContain(
      "IF p_package_size NOT IN ('small','medium','large') THEN",
    );
    expect(createAnterior).not.toContain("p_source_type IS NULL");

    const availAnterior = blockOf(g8, "public.mobility_update_driver_availability(");
    expect(availAnterior).toContain("IF p_action NOT IN (");
    expect(availAnterior).not.toContain("p_action IS NULL");
  });

  it("os 7 guardas da onda 11 tem portao de presenca", () => {
    const list = blockOf(onda11, "public.mobility_list_driver_offers(");
    expect(list).toContain(
      "IF p_strategy IS NULL OR p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN",
    );
    expect(list).toContain("IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN");
    expect(list).toContain(
      "IF p_sort_by IS NULL OR p_sort_by NOT IN ('created_at', 'suggested_price', 'departure_time') THEN",
    );

    const accept = blockOf(onda11, "public.accept_ride_atomic(");
    expect(accept).toContain(
      "IF p_strategy IS NULL OR p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN",
    );

    const create = blockOf(onda11, "public.mobility_create_delivery_atomic(");
    expect(create).toContain(
      "IF p_source_type IS NULL OR p_source_type NOT IN ('passenger','business','gastronomy','service') THEN",
    );
    expect(create).toContain(
      "IF p_package_size IS NULL OR p_package_size NOT IN ('small','medium','large') THEN",
    );

    const avail = blockOf(onda11, "public.mobility_update_driver_availability(");
    expect(avail).toContain("IF p_action IS NULL OR p_action NOT IN (");
  });

  it("os blocos republicados sao as vigentes fora os guardas (diff mecanico)", () => {
    const reverts: Array<[string, string]> = [
      ["IF p_strategy IS NULL OR p_strategy NOT IN", "IF p_strategy NOT IN"],
      ["IF p_limit IS NULL OR p_limit NOT BETWEEN", "IF p_limit NOT BETWEEN"],
      ["IF p_sort_by IS NULL OR p_sort_by NOT IN", "IF p_sort_by NOT IN"],
      ["IF p_source_type IS NULL OR p_source_type NOT IN", "IF p_source_type NOT IN"],
      ["IF p_package_size IS NULL OR p_package_size NOT IN", "IF p_package_size NOT IN"],
      ["IF p_action IS NULL OR p_action NOT IN", "IF p_action NOT IN"],
    ];
    const revert = (block: string) =>
      reverts.reduce((acc, [from, to]) => acc.split(from).join(to), block);

    expect(revert(blockOf(onda11, "public.mobility_list_driver_offers("))).toBe(
      blockOf(onda8, "public.mobility_list_driver_offers("),
    );
    expect(revert(blockOf(onda11, "public.accept_ride_atomic("))).toBe(
      blockOf(onda8, "public.accept_ride_atomic("),
    );
    expect(revert(blockOf(onda11, "public.mobility_update_driver_availability("))).toBe(
      blockOf(g8, "public.mobility_update_driver_availability("),
    );

    const aclOf = (sql: string) =>
      sliceFn(
        sql,
        "REVOKE ALL ON FUNCTION public.mobility_create_delivery_atomic(",
        "TO service_role;",
      );
    const createNovo =
      sliceFn(
        onda11,
        "FUNCTION public.mobility_create_delivery_atomic(",
        "$function$;",
      ) +
      "\n\n" +
      aclOf(onda11);
    const createVigente =
      sliceFn(
        createSrc,
        "FUNCTION public.mobility_create_delivery_atomic(",
        "$function$;",
      ) +
      "\n\n" +
      aclOf(createSrc);
    expect(revert(createNovo)).toBe(createVigente);
  });

  it("auditados e limpos: resolucao G16 ja tem portao de presenca", () => {
    const g16 = read(G16_MIGRATION);
    expect(g16).toContain("IF v_status IS NOT NULL");
    expect(g16).toContain(
      "AND v_status NOT IN ('pending','in_progress','resolved','escalated') THEN",
    );
  });

  it("auditados e limpos: validador de registro normaliza antes do NOT IN", () => {
    const reg = read(REGISTRATION_MIGRATION);
    // COALESCE(...,'') faz '' cair fora dos conjuntos: o guarda dispara.
    expect(reg).toContain("upper(btrim(COALESCE(p_license_category, '')))");
    expect(reg).toContain("lower(btrim(COALESCE(p_vehicle_type, '')))");
    expect(reg).toContain("IF v_category NOT IN ('A', 'B', 'AB', 'C', 'D', 'E') THEN");
  });

  it("auditados e limpos: claim de quote e create_ride sao fail-closed sem NOT IN nu", () => {
    const quotes = read(QUOTES_MIGRATION);
    // p_mode NULL nao casa linha no SELECT: o NOT FOUND recusa a claim.
    expect(quotes).toContain("quote.mode = p_mode");
    expect(quotes).toContain(
      "RAISE EXCEPTION 'valid server-owned mobility quote is required'",
    );
    // create_ride ja nasceu com portao explicito de presenca.
    expect(quotes).toContain(
      "IF p_available_seats IS NULL OR p_available_seats < 1 OR p_available_seats > 8 THEN",
    );
  });
});
