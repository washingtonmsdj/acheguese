-- Admin onda 8: paginacao real da fila de Qualidade de Dados.
-- A RPC original (20260906091527) limitava a resposta a 50 linhas e nao
-- devolvia total: com 51+ correcoes num estado, as mais antigas eram
-- inalcancaveis pela tela. Esta migration troca a assinatura por
-- (p_status, p_limit, p_offset) e devolve total_count exato do filtro
-- em todas as linhas -- inclusive numa pagina alem do fim, via a linha
-- sentinela do LEFT JOIN sobre o total (mesmo desenho de
-- admin_list_user_account_contexts, 20260719010000). O portao de admin,
-- a validacao de status, a ordem estavel (created_at DESC, id DESC) e
-- os grants sao os mesmos da G6; muda so o contrato de paginacao.
-- DDL transacional: quem chama nunca observa a RPC ausente.

BEGIN;

DROP FUNCTION IF EXISTS public.list_business_profile_correction_queue(
  text,
  integer
);

CREATE FUNCTION public.list_business_profile_correction_queue(
  p_status text DEFAULT 'pending'::text,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id uuid,
  business_id uuid,
  profile_id uuid,
  business_name text,
  field_code text,
  proposed_value text,
  source_url text,
  explanation text,
  status text,
  created_at timestamp with time zone,
  total_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
SET statement_timeout TO '3s'
AS $function$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
  v_offset integer := LEAST(GREATEST(COALESCE(p_offset, 0), 0), 10000);
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(private.is_admin_user(auth.uid()), false) THEN
    RAISE EXCEPTION 'business_profile_correction_queue_not_authorized'
      USING ERRCODE = '42501';
  END IF;

  IF p_status IS NOT NULL
     AND p_status NOT IN ('pending', 'under_review', 'applied', 'rejected') THEN
    RAISE EXCEPTION 'invalid_business_profile_correction_status'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH filtered AS (
    SELECT
      c.id,
      c.business_id,
      bd.profile_id,
      COALESCE(p.display_name, p.name)::text AS business_name,
      c.field_code,
      c.proposed_value,
      c.source_url,
      c.explanation,
      c.status,
      c.created_at
    FROM public.business_profile_corrections c
    JOIN public.business_data bd ON bd.id = c.business_id
    JOIN public.profiles p ON p.id = bd.profile_id
    WHERE p_status IS NULL OR c.status = p_status
  ),
  totals AS (
    SELECT count(*)::bigint AS total_count
    FROM filtered
  ),
  page_rows AS (
    SELECT f.*
    FROM filtered f
    ORDER BY f.created_at DESC, f.id DESC
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    page_row.id,
    page_row.business_id,
    page_row.profile_id,
    page_row.business_name,
    page_row.field_code,
    page_row.proposed_value,
    page_row.source_url,
    page_row.explanation,
    page_row.status,
    page_row.created_at,
    totals.total_count
  FROM totals
  LEFT JOIN page_rows AS page_row ON TRUE
  ORDER BY page_row.created_at DESC NULLS LAST, page_row.id DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_business_profile_correction_queue(
  text, integer, integer
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_business_profile_correction_queue(
  text, integer, integer
) TO authenticated, service_role;

COMMENT ON FUNCTION public.list_business_profile_correction_queue(
  text, integer, integer
) IS
  'Admin-only paginated business profile correction queue. Returns the exact filtered total_count on every row (and on a sentinel row when the page is empty).';

COMMIT;
