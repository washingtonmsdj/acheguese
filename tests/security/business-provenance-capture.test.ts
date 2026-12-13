import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../..");
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("business provenance capture write path", () => {
  const migration = read(
    "supabase/migrations/20261212601000_record_business_provenance_capture.sql",
  );

  it("only manager or admin can record, anon/public revoked", () => {
    expect(migration).toContain("private.is_admin_user(auth.uid())");
    expect(migration).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(migration).toContain(
      "revoke all on function public.record_business_provenance_capture(uuid, jsonb)",
    );
    expect(migration).toContain("from public, anon");
  });

  it("revalidates sources server-side and re-derives source_kind from method", () => {
    expect(migration).toContain("when 'dono-confirmou' then 'institution_declared'");
    expect(migration).toContain("'^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'");
    expect(migration).toContain("v_captured_at > now() + interval '5 minutes'");
    expect(migration).toContain("jsonb_array_length(p_sources) not between 1 and 10");
  });

  it("revalidates method x host coherence server-side (onda 10)", () => {
    const coherence = read(
      "supabase/migrations/20261212602000_provenance_capture_method_host_coherence.sql",
    );
    // Helper privado espelha o contrato do app, fail-closed.
    expect(coherence).toContain(
      "create or replace function private.provenance_method_host_coherent",
    );
    expect(coherence).toContain("host = 'instagram.com'");
    expect(coherence).toContain("'maps.app.goo.gl'");
    expect(coherence).toContain("'linktr.ee'");
    expect(coherence).toContain(
      "revoke all on function private.provenance_method_host_coherent(text, text)",
    );
    // Barreira na gravação E na fusão do metadata (dado sujo antigo cai).
    expect(coherence).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(coherence).toContain(
      "and private.provenance_method_host_coherent(elem ->> 'method', elem ->> 'url')",
    );
    // Fronteira de autorização e idempotência preservadas da onda anterior.
    expect(coherence).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(coherence).toContain("insert into public.business_profile_fact_provenance");
    expect(coherence).toContain("limit 10");
  });

  it("dono-confirmou exige dono do perfil, nao gestor/admin (onda 11)", () => {
    const ownerGate = read(
      "supabase/migrations/20261212603000_provenance_owner_confirmation_gate.sql",
    );
    // Helper privado: dono direto do perfil ou membro ativo role=owner.
    // Admin da plataforma, membro admin e escopo institucional delegado
    // (can_operate) NAO contam como dono.
    expect(ownerGate).toContain(
      "create or replace function private.is_business_profile_owner",
    );
    expect(ownerGate).toContain("p.user_id = auth.uid()");
    expect(ownerGate).toContain("pm.role = 'owner'");
    expect(ownerGate).toContain("pm.is_active = true");
    expect(ownerGate).toContain(
      "revoke all on function private.is_business_profile_owner(uuid)",
    );
    // Barreira antes de gravar qualquer fato do lote.
    expect(ownerGate).toContain(
      "business_provenance_owner_confirmation_not_authorized",
    );
    expect(ownerGate).toContain(
      "not private.is_business_profile_owner(v_profile_id)",
    );
    // Contrato anterior preservado: autorizacao geral, coerencia
    // metodo x host e idempotencia continuam na RPC recriada.
    expect(ownerGate).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(ownerGate).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(ownerGate).toContain("insert into public.business_profile_fact_provenance");
    // UI admin nao oferece declarar confirmacao do dono por ele.
    const adminPage = read("src/modules/admin/pages/AdminDataQuality.tsx");
    expect(adminPage).not.toContain('{ value: "dono-confirmou"');
    // Erro do gate vira mensagem honesta, nao generica de leitura.
    const service = read(
      "src/core/business/services/BusinessProvenanceService.ts",
    );
    expect(service).toContain("owner_confirmation_not_authorized");
  });

  it("writes canonical fact idempotently and merges metadata.provenance capped", () => {
    expect(migration).toContain("insert into public.business_profile_fact_provenance");
    expect(migration).toContain("'business.capture'");
    expect(migration).toContain("do nothing");
    expect(migration).toContain("distinct on (elem ->> 'method', elem ->> 'url')");
    expect(migration).toContain("limit 10");
    expect(migration).toContain("'{provenance}'");
  });

  it("fonte precisa ser publica no servidor tambem (onda 14)", () => {
    const pub = read(
      "supabase/migrations/20261212605000_provenance_public_source_host.sql",
    );
    // Helper privado espelha o contrato do app: localhost, nome sem
    // dominio, sufixo .local e IP literal nao sao pagina publica.
    expect(pub).toContain(
      "create or replace function private.provenance_source_host_is_public",
    );
    expect(pub).toContain("'localhost'");
    expect(pub).toContain("host not like '%.%'");
    expect(pub).toContain("'%.local'");
    expect(pub).toContain("^[0-9]+\\.[0-9]+\\.[0-9]+\\.[0-9]+$");
    expect(pub).toContain(
      "revoke all on function private.provenance_source_host_is_public(text)",
    );
    // Barreira nas DUAS RPCs, na gravacao E na fusao do metadata
    // (fonte local antiga nao sobrevive a proxima captura).
    const writeChecks = pub.match(
      /or not private\.provenance_source_host_is_public\(v_url\)/g,
    );
    expect(writeChecks).toHaveLength(2);
    const mergeChecks = pub.match(
      /and private\.provenance_source_host_is_public\(elem ->> 'url'\)/g,
    );
    expect(mergeChecks).toHaveLength(2);
    // Contratos anteriores preservados nas RPCs recriadas.
    expect(pub).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(pub).toContain("private.is_business_profile_owner(v_profile_id)");
    expect(pub).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(pub).toContain("insert into public.business_profile_fact_provenance");
    expect(pub).toContain("update public.menu_items");
    expect(pub).toContain("limit 10");
  });

  it("identidade da fonte e a pagina no servidor tambem (onda 15)", () => {
    const canon = read(
      "supabase/migrations/20261212606000_provenance_canonical_source_url.sql",
    );
    // Helper privado espelha o contrato do app: fragmento fora (nunca
    // sai do navegador), porta padrao fora, host em minusculas; query
    // e porta nao padrao ficam na identidade.
    expect(canon).toContain(
      "create or replace function private.provenance_canonical_source_url",
    );
    expect(canon).toContain("split_part(coalesce(p_url, ''), '#', 1)");
    expect(canon).toContain("port::bigint = 443");
    expect(canon).toContain(
      "revoke all on function private.provenance_canonical_source_url(text)",
    );
    // Gravacao canonizada nas DUAS RPCs (fato + metadata recebem a
    // mesma forma que o app grava).
    const writes = canon.match(
      /v_url := private\.provenance_canonical_source_url\(v_url\)/g,
    );
    expect(writes).toHaveLength(2);
    // Fusao canoniza os dois ramos: fonte nova ja nasce canonica e
    // variante antiga do metadata funde na forma canonica.
    const mergesNew = canon.match(
      /'url', private\.provenance_canonical_source_url\(value ->> 'url'\)/g,
    );
    expect(mergesNew).toHaveLength(2);
    const mergesOld = canon.match(
      /jsonb_set\(value, '\{url\}', to_jsonb\(private\.provenance_canonical_source_url\(value ->> 'url'\)\)\)/g,
    );
    expect(mergesOld).toHaveLength(2);
    // Contratos anteriores preservados nas RPCs recriadas.
    expect(canon).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(canon).toContain("private.is_business_profile_owner(v_profile_id)");
    expect(canon).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(canon).toContain(
      "or not private.provenance_source_host_is_public(v_url)",
    );
    expect(canon).toContain("insert into public.business_profile_fact_provenance");
    expect(canon).toContain("update public.menu_items");
    expect(canon).toContain("limit 10");
  });

  it("forma da fonte e a mesma nas duas pontas no servidor tambem (onda 16)", () => {
    const form = read(
      "supabase/migrations/20261212607000_provenance_source_form_parity.sql",
    );
    // Faixa de porta: a regex aceitava :99999 (o parser do app
    // recusa: fonte gravada que a leitura nunca sustenta) e o
    // helper canonico estourava bigint com porta de 20 digitos,
    // derrubando a captura com erro cru em vez da recusa limpa.
    // Helper privado espelha a faixa do parser (0-65535).
    expect(form).toContain(
      "create or replace function private.provenance_source_port_is_valid",
    );
    expect(form).toContain("char_length(port) > 5");
    expect(form).toContain("port::bigint <= 65535");
    expect(form).toContain(
      "revoke all on function private.provenance_source_port_is_valid(text)",
    );
    // Barreira nas DUAS RPCs, na gravacao E na fusao do metadata
    // (fonte com porta impossivel antiga nao sobrevive a captura).
    const writeChecks = form.match(
      /or not private\.provenance_source_port_is_valid\(v_url\)/g,
    );
    expect(writeChecks).toHaveLength(2);
    const mergeChecks = form.match(
      /and private\.provenance_source_port_is_valid\(elem ->> 'url'\)/g,
    );
    expect(mergeChecks).toHaveLength(2);
    // Canonico unifica o ponto final do host (mesma pagina da forma
    // sem ponto) e nunca estoura: porta longa demais volta como
    // veio pras barreiras julgarem.
    expect(form).toContain("regexp_replace");
    expect(form).toContain("char_length(port) > 5 then p_url");
    // Contratos anteriores preservados nas RPCs recriadas.
    expect(form).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(form).toContain("private.is_business_profile_owner(v_profile_id)");
    expect(form).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(form).toContain(
      "or not private.provenance_source_host_is_public(v_url)",
    );
    expect(form).toContain("insert into public.business_profile_fact_provenance");
    expect(form).toContain("update public.menu_items");
    expect(form).toContain("limit 10");
  });

  it("registrar fonte no item do gate: RPC governada, dono so pelo dono (onda 12)", () => {
    const itemRpc = read(
      "supabase/migrations/20261212604000_record_menu_item_provenance_capture.sql",
    );
    // Fronteira: admin da plataforma ou gestor do perfil; anon fora.
    expect(itemRpc).toContain("private.is_admin_user(auth.uid())");
    expect(itemRpc).toContain("private.can_operate_business_profile(v_profile_id)");
    expect(itemRpc).toContain(
      "revoke all on function public.record_menu_item_provenance_capture(uuid, jsonb)",
    );
    expect(itemRpc).toContain("from public, anon");
    // dono-confirmou nao se declara por terceiro, nem no item.
    expect(itemRpc).toContain(
      "menu_item_provenance_owner_confirmation_not_authorized",
    );
    expect(itemRpc).toContain("private.is_business_profile_owner(v_profile_id)");
    // Revalida fonte + coerencia metodo x host e funde com teto.
    expect(itemRpc).toContain(
      "or not private.provenance_method_host_coherent(v_method, v_url)",
    );
    expect(itemRpc).toContain("update public.menu_items");
    expect(itemRpc).toContain("limit 10");
    // A tela do gate tem a acao ligada no servico, sem oferecer dono-confirmou.
    const adminPage = read("src/modules/admin/pages/AdminDataQuality.tsx");
    expect(adminPage).toContain("Registrar fonte no item");
    expect(adminPage).toContain("recordMenuItemCaptureSources");
    expect(adminPage).not.toContain('{ value: "dono-confirmou"');
    const service = read(
      "src/core/business/services/BusinessProvenanceService.ts",
    );
    expect(service).toContain("record_menu_item_provenance_capture");
  });
});
