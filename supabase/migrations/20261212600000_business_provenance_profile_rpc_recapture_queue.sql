-- Proveniência da empresa: leitura canônica via RPC + fila de recaptura.
--
-- A evidência por campo já vive em business_profile_fact_provenance
-- (20260906104918), mas o app nunca lia: selo e fila enxergavam só
-- metadata.provenance, e empresa com fato verificado caía como legado
-- sem fonte. Estas RPCs expõem a leitura com a mesma fronteira da RLS
-- da tabela (gestor do perfil ou admin) e a fila de recaptura só admin,
-- no mesmo padrão de list_business_profile_correction_queue.
-- O veredito/prioridade continua no contrato puro do app
-- (src/core/business/dataProvenance.ts) — RPC só entrega candidato+fato.

create or replace function public.get_business_profile_provenance(
  p_business_id uuid
)
returns table(
  field_code text,
  source_kind text,
  source_url text,
  observed_at timestamptz,
  verification_state text
)
language plpgsql
stable security definer
set search_path to 'pg_catalog', 'public', 'private'
set statement_timeout to '3s'
as $function$
begin
  if auth.uid() is null or not (
    coalesce(private.is_admin_user(auth.uid()), false)
    or exists (
      select 1
      from public.business_data bd
      where bd.id = p_business_id
        and private.can_operate_business_profile(bd.profile_id)
    )
  ) then
    raise exception 'business_profile_provenance_not_authorized'
      using errcode = '42501';
  end if;

  return query
  select
    prov.field_code,
    prov.source_kind,
    prov.source_url,
    prov.observed_at,
    prov.verification_state
  from public.business_profile_fact_provenance prov
  where prov.business_id = p_business_id
    and prov.verification_state in ('observed', 'verified')
  order by prov.observed_at desc, prov.id desc
  limit 100;
end;
$function$;

create or replace function public.list_business_provenance_recapture_queue(
  p_limit integer default 100
)
returns table(
  business_id uuid,
  profile_id uuid,
  business_name text,
  is_verified boolean,
  metadata jsonb,
  updated_at timestamptz,
  fact_sources jsonb
)
language plpgsql
stable security definer
set search_path to 'pg_catalog', 'public', 'private'
set statement_timeout to '3s'
as $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  if auth.uid() is null
     or not coalesce(private.is_admin_user(auth.uid()), false) then
    raise exception 'business_provenance_recapture_queue_not_authorized'
      using errcode = '42501';
  end if;

  -- Candidato a recaptura: selo ligado (legado ou sustentado), ou já tem
  -- alguma evidência registrada pra conferir frescor/segunda fonte.
  -- Empresa sem selo e sem fonte não inunda a fila — é captação nova.
  return query
  select
    bd.id,
    bd.profile_id,
    bd.business_name,
    bd.is_verified,
    bd.metadata,
    bd.updated_at,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'field_code', prov.field_code,
            'source_kind', prov.source_kind,
            'source_url', prov.source_url,
            'observed_at', prov.observed_at,
            'verification_state', prov.verification_state
          )
          order by prov.observed_at desc, prov.id desc
        )
        from (
          select *
          from public.business_profile_fact_provenance f
          where f.business_id = bd.id
            and f.verification_state in ('observed', 'verified')
          order by f.observed_at desc, f.id desc
          limit 20
        ) prov
      ),
      '[]'::jsonb
    )
  from public.business_data bd
  where bd.is_verified
     or bd.metadata ? 'provenance'
     or exists (
       select 1
       from public.business_profile_fact_provenance f
       where f.business_id = bd.id
         and f.verification_state in ('observed', 'verified')
     )
  order by bd.is_verified desc, bd.updated_at asc, bd.id asc
  limit v_limit;
end;
$function$;

revoke all on function public.get_business_profile_provenance(uuid)
  from public, anon;
grant execute on function public.get_business_profile_provenance(uuid)
  to authenticated;

revoke all on function public.list_business_provenance_recapture_queue(integer)
  from public, anon;
grant execute on function public.list_business_provenance_recapture_queue(integer)
  to authenticated;

comment on function public.get_business_profile_provenance(uuid) is
  'Field-level provenance for one business profile; manager or admin only. Verdict rules live in the app contract (dataProvenance).';
comment on function public.list_business_provenance_recapture_queue(integer) is
  'Admin recapture candidates: verified seal or recorded evidence, with metadata and canonical fact sources. Priority/verdict computed by the app contract.';
