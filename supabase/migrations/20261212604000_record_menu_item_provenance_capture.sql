-- Registrar fonte direto no item de cardapio a partir do gate do
-- primeiro cardapio real (AdminDataQuality).
--
-- Ate aqui o gate so mostrava o bloqueio ("nenhum item com preco
-- confirmado") sem acao: a proveniencia do item vive em
-- menu_items.metadata.provenance e nao havia caminho de escrita
-- governado pra ela — so a criacao do item gravava fonte. Esta RPC e
-- o caminho: mesmo contrato da captura da empresa (revalida fonte e
-- coerencia metodo x host no servidor, dedupe metodo+URL mantendo a
-- captura mais recente, teto de 10, preserva as outras chaves do
-- metadata), com as mesmas fronteiras:
-- - so admin da plataforma ou gestor do perfil do restaurante;
-- - `dono-confirmou` so pelo dono do perfil (admin nao declara
--   confirmacao do dono pelo dono — gate da onda 11);
-- - item inexistente recusa; lote invalido nao grava nada.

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
