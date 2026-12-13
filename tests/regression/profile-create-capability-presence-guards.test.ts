import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const ONDA13_MIGRATION =
  "supabase/migrations/20261212666000_create_profile_capability_presence_guards.sql";
const CREATE_VIGENTE =
  "supabase/migrations/20260718170000_consolidate_entity_contact_channels.sql";
const CREATE_ANTERIOR =
  "supabase/migrations/20260707232826_route_profile_mutation_rpcs_through_edge_function.sql";
const NICHE_VIGENTE =
  "supabase/migrations/20260426000000_add_niche_versioning_system.sql";
const HARDENING =
  "supabase/migrations/20260707153515_harden_gastronomy_niche_capability_rpcs.sql";
const ONDA2_MIGRATION =
  "supabase/migrations/20261212660000_driver_registration_server_validation.sql";

const onda13 = read(ONDA13_MIGRATION);
const createVigente = read(CREATE_VIGENTE);
const nicheVigente = read(NICHE_VIGENTE);

// Bloco de uma funcao: da assinatura ate o fechamento $$; inclusive.
const fnBlock = (sql: string, signature: string) => {
  const start = sql.indexOf(`FUNCTION ${signature}`);
  const end = sql.indexOf("$$;", start);
  return sql.slice(start, end + 3);
};

const definitionsOf = (signature: string) =>
  readdirSync(resolve(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .filter((name) =>
      read(`supabase/migrations/${name}`).includes(
        `CREATE OR REPLACE FUNCTION ${signature}`,
      ),
    );

describe("create_profile/capability presence guards (motoboy onda 13)", () => {
  it("as definicoes vigentes das 3 funcoes sao as da onda 13", () => {
    const base = (path: string) => path.split("/").pop();
    expect(
      definitionsOf("private.profile_create_profile_with_extension("),
    ).toEqual([base(CREATE_ANTERIOR), base(CREATE_VIGENTE), base(ONDA13_MIGRATION)]);
    expect(definitionsOf("has_niche_capability(")).toEqual([
      base(NICHE_VIGENTE),
      base(ONDA13_MIGRATION),
    ]);
    expect(definitionsOf("add_niche_capability(")).toEqual([
      base(NICHE_VIGENTE),
      base(ONDA13_MIGRATION),
    ]);
  });

  it("a vigente do create_profile deixava NULL atravessar tipo e handle (o buraco)", () => {
    // NULL NOT IN (...) e NULL !~ '...' resultam NULL e o IF nao dispara.
    const anterior = fnBlock(
      createVigente,
      "private.profile_create_profile_with_extension(",
    );
    expect(anterior).toContain(
      "IF p_profile_type NOT IN ('personal', 'business', 'professional', 'driver') THEN",
    );
    expect(anterior).not.toContain("p_profile_type IS NULL");
    expect(anterior).toContain(
      "IF v_normalized_handle !~ '^[a-z0-9][a-z0-9-]{2,99}$' THEN",
    );
    expect(anterior).not.toContain("v_normalized_handle IS NULL");
  });

  it("a vigente do create_profile so conferia 5 campos do driver com IS NULL puro", () => {
    const anterior = fnBlock(
      createVigente,
      "private.profile_create_profile_with_extension(",
    );
    // Vazios atravessavam: expiry '' morria no cast ::DATE com erro cru e
    // year '' nascia NULL pelo NULLIF do INSERT.
    expect(anterior).toContain("p_extension_data->>'license_category' IS NULL");
    expect(anterior).toContain("p_extension_data->>'license_expiry' IS NULL");
    expect(anterior).toContain("p_extension_data->>'license_state' IS NULL");
    expect(anterior).toContain("p_extension_data->>'vehicle_type' IS NULL");
    expect(anterior).toContain("p_extension_data->>'vehicle_year' IS NULL");
    // Os outros tres ja usavam o desenho certo na mesma condicao
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'vehicle_plate'), '') IS NULL",
    );
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'vehicle_model'), '') IS NULL",
    );
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'vehicle_color'), '') IS NULL",
    );
  });

  it("as vigentes das capabilities deixavam capability NULL/blanca atravessar", () => {
    const has = fnBlock(nicheVigente, "has_niche_capability(");
    expect(has).toContain("RETURN v_capabilities ? p_capability;");
    expect(has).not.toContain("p_capability IS NULL");

    const add = fnBlock(nicheVigente, "add_niche_capability(");
    expect(add).toContain("IF v_current_capabilities ? p_capability THEN");
    // Sem portao, o add gravava jsonb_build_array(NULL) em enabled_capabilities
    expect(add).toContain("jsonb_build_array(p_capability)");
    expect(add).not.toContain("p_capability IS NULL");
  });

  it("os portoes da onda 13 estao presentes nas 3 funcoes", () => {
    const create = fnBlock(
      onda13,
      "private.profile_create_profile_with_extension(",
    );
    expect(create).toContain(
      "IF p_profile_type IS NULL OR p_profile_type NOT IN ('personal', 'business', 'professional', 'driver') THEN",
    );
    expect(create).toContain(
      "IF v_normalized_handle IS NULL OR v_normalized_handle !~ '^[a-z0-9][a-z0-9-]{2,99}$' THEN",
    );
    for (const field of [
      "license_category",
      "license_expiry",
      "license_state",
      "vehicle_type",
      "vehicle_year",
    ]) {
      expect(create).toContain(
        `NULLIF(btrim(p_extension_data->>'${field}'), '') IS NULL`,
      );
    }

    const has = fnBlock(onda13, "has_niche_capability(");
    expect(has).toContain(
      "IF p_capability IS NULL OR btrim(p_capability) = '' THEN",
    );
    expect(has).toContain("RETURN false;");

    const add = fnBlock(onda13, "add_niche_capability(");
    expect(add).toContain(
      "IF p_capability IS NULL OR btrim(p_capability) = '' THEN",
    );
    expect(add).toContain("RAISE EXCEPTION 'Capability is required';");
  });

  it("a republicacao das capabilities reproduz o hardening (invoker/search_path/ACL)", () => {
    const hardening = read(HARDENING);
    expect(hardening).toContain(
      "ALTER FUNCTION public.has_niche_capability(uuid, text)\n  SECURITY INVOKER;",
    );
    const has = fnBlock(onda13, "has_niche_capability(");
    expect(has).toContain("SECURITY INVOKER");
    expect(has).toContain("SET search_path = public, pg_temp");
    const add = fnBlock(onda13, "add_niche_capability(");
    expect(add).toContain("SET search_path = public, pg_temp");
    // ACL service_role reafirmada na onda 13 (CREATE OR REPLACE nao a perde,
    // mas a republicacao a declara)
    expect(onda13).toContain(
      "GRANT EXECUTE ON FUNCTION public.has_niche_capability(uuid, text) TO service_role;",
    );
    expect(onda13).toContain(
      "GRANT EXECUTE ON FUNCTION public.add_niche_capability(uuid, text, uuid) TO service_role;",
    );
    expect(onda13).toContain(
      "GRANT EXECUTE ON FUNCTION private.profile_create_profile_with_extension(",
    );
  });

  it("os blocos republicados sao as vigentes fora os portoes (diff mecanico)", () => {
    // Reversoes por funcao: a lista nao pode ser compartilhada porque o
    // create_profile vigente ja tem SET search_path no cabecalho (a
    // reversao do hardening so vale pras capabilities).
    const apply =
      (pairs: Array<[string, string]>) =>
      (block: string) =>
        pairs.reduce((acc, [from, to]) => acc.split(from).join(to), block);

    const revertCreate = apply([
      [
        "IF p_profile_type IS NULL OR p_profile_type NOT IN",
        "IF p_profile_type NOT IN",
      ],
      [
        "IF v_normalized_handle IS NULL OR v_normalized_handle !~",
        "IF v_normalized_handle !~",
      ],
      ...[
        "license_category",
        "license_expiry",
        "license_state",
        "vehicle_type",
        "vehicle_year",
      ].map(
        (field) =>
          [
            `NULLIF(btrim(p_extension_data->>'${field}'), '') IS NULL`,
            `p_extension_data->>'${field}' IS NULL`,
          ] as [string, string],
      ),
    ]);
    const revertHas = apply([
      // hardening reproduzido
      [
        "SECURITY INVOKER\nSTABLE\nSET search_path = public, pg_temp",
        "SECURITY DEFINER\nSTABLE",
      ],
      // portao inserido
      [
        "  IF p_capability IS NULL OR btrim(p_capability) = '' THEN\n    RETURN false;\n  END IF;\n\n",
        "",
      ],
    ]);
    const revertAdd = apply([
      // hardening reproduzido
      [
        "SECURITY DEFINER\nSET search_path = public, pg_temp\nAS $$",
        "SECURITY DEFINER\nAS $$",
      ],
      // portao inserido
      [
        "  IF p_capability IS NULL OR btrim(p_capability) = '' THEN\n    RAISE EXCEPTION 'Capability is required';\n  END IF;\n\n",
        "",
      ],
    ]);

    expect(
      revertCreate(
        fnBlock(onda13, "private.profile_create_profile_with_extension("),
      ),
    ).toBe(
      fnBlock(createVigente, "private.profile_create_profile_with_extension("),
    );
    expect(revertHas(fnBlock(onda13, "has_niche_capability("))).toBe(
      fnBlock(nicheVigente, "has_niche_capability("),
    );
    expect(revertAdd(fnBlock(onda13, "add_niche_capability("))).toBe(
      fnBlock(nicheVigente, "add_niche_capability("),
    );
  });

  it("auditados e limpos: mark_niche_needs_upgrade devolve a contagem real", () => {
    // ?| com array NULL nao casa nenhuma linha e o retorno e o ROW_COUNT
    // real (0) -- sem efeito inventado, sem portao necessario.
    const mark = fnBlock(nicheVigente, "mark_niche_needs_upgrade(");
    expect(mark).toContain("NOT (enabled_capabilities ?| p_missing_capabilities)");
    expect(mark).toContain("GET DIAGNOSTICS v_updated_count = ROW_COUNT;");
  });

  it("auditados e limpos: business/professional ja usam NULLIF(btrim) e a onda 2 valida formato", () => {
    const anterior = fnBlock(
      createVigente,
      "private.profile_create_profile_with_extension(",
    );
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'legal_name'), '') IS NULL",
    );
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'profession'), '') IS NULL",
    );
    expect(anterior).toContain(
      "NULLIF(btrim(p_extension_data->>'location_id'), '') IS NULL",
    );

    // O caminho de mobilidade valida formato/coerencia antes de delegar
    const onda2 = read(ONDA2_MIGRATION);
    expect(onda2).toContain("private.mobility_driver_identity_error(");
    expect(onda2).toContain(
      "RETURN private.profile_create_profile_with_extension(",
    );
  });
});
