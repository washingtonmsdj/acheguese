-- Fonte de proveniencia precisa ser pagina publica tambem no
-- servidor (espelha o contrato do app, onda 14 da lane de dados).
--
-- As barreiras anteriores validavam forma (https, sem credencial) e
-- coerencia metodo x host, mas aceitavam host local/privado:
-- https://127.0.0.1, https://localhost, IP de LAN, nome sem dominio
-- (intranet) e IP literal viravam fonte gravada no fato canonico e no
-- metadata -- e dois hosts locais "diferentes" contavam independencia
-- na leitura. Fonte local nao prova nada sobre o negocio: nao e
-- pagina publica acessivel a ninguem. Agora o helper
-- private.provenance_source_host_is_public barra na gravacao E na
-- fusao do metadata (fonte local antiga nao sobrevive a proxima
-- captura), nas duas RPCs de captura (empresa e item de cardapio).
-- IP literal, mesmo publico, nao vale: sem dominio registravel nao
-- ha pagina identificavel do negocio nem independencia contavel.
-- Contrato restante identico as migrations 20261212160000/170000.

create or replace function private.provenance_source_host_is_public(
  p_url text
)
returns boolean
language sql
immutable
set search_path to 'pg_catalog', 'public', 'private'
as $function$
  with parsed as (
    select lower(substring(p_url from '^https://([^/:?#]+)')) as host
  )
  select coalesce(
    case
      when host is null then false
      when host = 'localhost' then false
      when host like '%.localhost' then false
      when host like '%.local' then false
      when host not like '%.%' then false
      when host ~ '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' then false
      else true
    end,
    false
  )
  from parsed;
$function$;

revoke all on function private.provenance_source_host_is_public(text)
  from public, anon, authenticated;

comment on function private.provenance_source_host_is_public(text) is
  'True only for a public source host, mirroring the app contract: not localhost, not a single-label name, not a .local suffix, not an IP literal. Fail-closed on unparseable URL.';

create or replace function public.record_business_provenance_capture(
  p_business_id uuid,
  p_sources jsonb
)
returns table(
  recorded integer,
  total_sources integer
)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
set statement_timeout to '3s'
as $function$
declare
  v_profile_id uuid;
  v_metadata jsonb;
  v_recorded integer := 0;
  v_inserted integer;
  v_source jsonb;
  v_method text;
  v_url text;
  v_captured_at timestamptz;
  v_source_kind text;
  v_merged jsonb;
begin
  select bd.profile_id, coalesce(bd.metadata, '{}'::jsonb)
    into v_profile_id, v_metadata
  from public.business_data bd
  where bd.id = p_business_id
  for update;

  if not found then
    raise exception 'business_provenance_business_not_found'
      using errcode = 'P0002';
  end if;

  if auth.uid() is null or not (
    coalesce(private.is_admin_user(auth.uid()), false)
    or private.can_operate_business_profile(v_profile_id)
  ) then
    raise exception 'business_provenance_capture_not_authorized'
      using errcode = '42501';
  end if;

  if p_sources is null
     or jsonb_typeof(p_sources) <> 'array'
     or jsonb_array_length(p_sources) not between 1 and 10 then
    raise exception 'invalid_business_provenance_sources'
      using errcode = '22023';
  end if;

  -- Confirmacao do dono so pelo dono: gestor/admin/delegado nao
  -- declara `dono-confirmou` (selo verificado sem prova do dono).
  -- Barreira antes do loop: lote recusado nao grava fato nenhum.
  if exists (
       select 1
       from jsonb_array_elements(p_sources) as elem
       where elem ->> 'method' = 'dono-confirmou'
     )
     and not private.is_business_profile_owner(v_profile_id)
  then
    raise exception 'business_provenance_owner_confirmation_not_authorized'
      using errcode = '42501';
  end if;

  for v_source in select value from jsonb_array_elements(p_sources)
  loop
    v_method := v_source ->> 'method';
    v_url := nullif(trim(coalesce(v_source ->> 'url', '')), '');

    v_source_kind := case v_method
      when 'dono-confirmou' then 'institution_declared'
      when 'site-oficial' then 'official_publication'
      when 'instagram-oficial' then 'official_publication'
      when 'google-maps' then 'third_party_directory'
      when 'visita-presencial' then 'admin_review'
      when 'telefone' then 'admin_review'
      when 'outro' then 'third_party_directory'
      else null
    end;

    if v_source_kind is null
       or v_url is null
       or char_length(v_url) > 2000
       -- https sem credencial embutida (user:pass@host recusado)
       or v_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
       -- coerência método × host revalidada no servidor (não confia
       -- no cliente): rótulo mentiroso não grava fato nem metadata
       or not private.provenance_method_host_coherent(v_method, v_url)
       or not private.provenance_source_host_is_public(v_url)
    then
      raise exception 'invalid_business_provenance_source'
        using errcode = '22023';
    end if;

    begin
      v_captured_at := (v_source ->> 'captured_at')::timestamptz;
    exception when others then
      raise exception 'invalid_business_provenance_source'
        using errcode = '22023';
    end;

    if v_captured_at is null or v_captured_at > now() + interval '5 minutes' then
      raise exception 'invalid_business_provenance_source'
        using errcode = '22023';
    end if;

    insert into public.business_profile_fact_provenance (
      business_id,
      field_code,
      value_jsonb,
      source_kind,
      source_url,
      observed_at,
      verification_state,
      verified_at
    )
    values (
      p_business_id,
      'business.capture',
      jsonb_build_object('method', v_method, 'url', v_url),
      v_source_kind,
      v_url,
      v_captured_at,
      case when v_method = 'dono-confirmou' then 'verified' else 'observed' end,
      case when v_method = 'dono-confirmou' then now() else null end
    )
    on conflict (
      business_id,
      field_code,
      source_kind,
      coalesce(source_url, ''),
      md5(value_jsonb::text),
      observed_at
    ) do nothing;

    get diagnostics v_inserted = row_count;
    v_recorded := v_recorded + v_inserted;
  end loop;

  -- Funde metadata.provenance: existentes + novas, dedupe método+URL
  -- mantendo a captura mais recente, teto de 10 (mesma regra do app).
  select coalesce(jsonb_agg(src order by src ->> 'captured_at' desc), '[]'::jsonb)
    into v_merged
  from (
    select src from (
    select distinct on (elem ->> 'method', elem ->> 'url') elem as src
    from (
      select value as elem
      from jsonb_array_elements(
        case
          when jsonb_typeof(v_metadata -> 'provenance' -> 'sources') = 'array'
            then v_metadata -> 'provenance' -> 'sources'
          else '[]'::jsonb
        end
      )
      union all
      select jsonb_build_object(
        'url', value ->> 'url',
        'method', value ->> 'method',
        'captured_at', value ->> 'captured_at'
      )
      from jsonb_array_elements(p_sources)
    ) all_sources
    where elem ->> 'method' in (
      'dono-confirmou', 'site-oficial', 'instagram-oficial',
      'google-maps', 'visita-presencial', 'telefone', 'outro'
    )
      and elem ->> 'url' ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
      and private.provenance_method_host_coherent(elem ->> 'method', elem ->> 'url')
      and private.provenance_source_host_is_public(elem ->> 'url')
    order by elem ->> 'method', elem ->> 'url', elem ->> 'captured_at' desc
    ) deduped
    order by src ->> 'captured_at' desc
    limit 10
  ) capped;

  update public.business_data
  set metadata = jsonb_set(
        v_metadata,
        '{provenance}',
        jsonb_build_object('sources', v_merged),
        true
      ),
      updated_at = now()
  where id = p_business_id;

  return query select v_recorded, jsonb_array_length(v_merged);
end;
$function$;

revoke all on function public.record_business_provenance_capture(uuid, jsonb)
  from public, anon;
grant execute on function public.record_business_provenance_capture(uuid, jsonb)
  to authenticated;

comment on function public.record_business_provenance_capture(uuid, jsonb) is
  'Record capture provenance sources for a business (manager or admin; dono-confirmou only by the profile owner): validates sources server-side, writes canonical fact rows idempotently and merges metadata.provenance (dedupe method+url, newest wins, cap 10).';

create or replace function public.record_menu_item_provenance_capture(
  p_menu_item_id uuid,
  p_sources jsonb
)
returns table(
  total_sources integer,
  sources jsonb
)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
set statement_timeout to '3s'
as $function$
declare
  v_profile_id uuid;
  v_metadata jsonb;
  v_source jsonb;
  v_method text;
  v_url text;
  v_captured_at timestamptz;
  v_merged jsonb;
begin
  select bd.profile_id, coalesce(mi.metadata, '{}'::jsonb)
    into v_profile_id, v_metadata
  from public.menu_items mi
  join public.menu_categories mc on mc.id = mi.category_id
  join public.menus m on m.id = mc.menu_id
  join public.business_data bd on bd.id = m.business_id
  where mi.id = p_menu_item_id
  for update of mi;

  if not found then
    raise exception 'menu_item_provenance_item_not_found'
      using errcode = 'P0002';
  end if;

  if auth.uid() is null or not (
    coalesce(private.is_admin_user(auth.uid()), false)
    or private.can_operate_business_profile(v_profile_id)
  ) then
    raise exception 'menu_item_provenance_capture_not_authorized'
      using errcode = '42501';
  end if;

  if p_sources is null
     or jsonb_typeof(p_sources) <> 'array'
     or jsonb_array_length(p_sources) not between 1 and 10 then
    raise exception 'invalid_menu_item_provenance_sources'
      using errcode = '22023';
  end if;

  if exists (
       select 1
       from jsonb_array_elements(p_sources) as elem
       where elem ->> 'method' = 'dono-confirmou'
     )
     and not private.is_business_profile_owner(v_profile_id)
  then
    raise exception 'menu_item_provenance_owner_confirmation_not_authorized'
      using errcode = '42501';
  end if;

  for v_source in select value from jsonb_array_elements(p_sources)
  loop
    v_method := v_source ->> 'method';
    v_url := nullif(trim(coalesce(v_source ->> 'url', '')), '');

    if v_method not in (
         'dono-confirmou', 'site-oficial', 'instagram-oficial',
         'google-maps', 'visita-presencial', 'telefone', 'outro'
       )
       or v_url is null
       or char_length(v_url) > 2000
       or v_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
       or not private.provenance_method_host_coherent(v_method, v_url)
       or not private.provenance_source_host_is_public(v_url)
    then
      raise exception 'invalid_menu_item_provenance_source'
        using errcode = '22023';
    end if;

    begin
      v_captured_at := (v_source ->> 'captured_at')::timestamptz;
    exception when others then
      raise exception 'invalid_menu_item_provenance_source'
        using errcode = '22023';
    end;

    if v_captured_at is null or v_captured_at > now() + interval '5 minutes' then
      raise exception 'invalid_menu_item_provenance_source'
        using errcode = '22023';
    end if;
  end loop;

  select coalesce(jsonb_agg(src order by src ->> 'captured_at' desc), '[]'::jsonb)
    into v_merged
  from (
    select src from (
    select distinct on (elem ->> 'method', elem ->> 'url') elem as src
    from (
      select value as elem
      from jsonb_array_elements(
        case
          when jsonb_typeof(v_metadata -> 'provenance' -> 'sources') = 'array'
            then v_metadata -> 'provenance' -> 'sources'
          else '[]'::jsonb
        end
      )
      union all
      select jsonb_build_object(
        'url', value ->> 'url',
        'method', value ->> 'method',
        'captured_at', value ->> 'captured_at'
      )
      from jsonb_array_elements(p_sources)
    ) all_sources
    where elem ->> 'method' in (
      'dono-confirmou', 'site-oficial', 'instagram-oficial',
      'google-maps', 'visita-presencial', 'telefone', 'outro'
    )
      and elem ->> 'url' ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^[:space:]]*)?$'
      and private.provenance_method_host_coherent(elem ->> 'method', elem ->> 'url')
      and private.provenance_source_host_is_public(elem ->> 'url')
    order by elem ->> 'method', elem ->> 'url', elem ->> 'captured_at' desc
    ) deduped
    order by src ->> 'captured_at' desc
    limit 10
  ) capped;

  update public.menu_items
  set metadata = jsonb_set(
        v_metadata,
        '{provenance}',
        jsonb_build_object('sources', v_merged),
        true
      )
  where id = p_menu_item_id;

  return query select jsonb_array_length(v_merged), v_merged;
end;
$function$;

revoke all on function public.record_menu_item_provenance_capture(uuid, jsonb)
  from public, anon;
grant execute on function public.record_menu_item_provenance_capture(uuid, jsonb)
  to authenticated;

comment on function public.record_menu_item_provenance_capture(uuid, jsonb) is
  'Record capture provenance sources on a menu item (platform admin or business manager; dono-confirmou only by the profile owner): validates sources server-side and merges menu_items.metadata.provenance (dedupe method+url, newest wins, cap 10, other metadata keys preserved).';
