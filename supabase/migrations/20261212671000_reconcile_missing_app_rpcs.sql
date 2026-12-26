BEGIN;

-- Onda 12 (comunidade) — varredura app x banco: RPCs chamadas pelo app sem
-- definição na linhagem. A varredura completa (116 nomes via .rpc(...) e
-- callLooseRpc(...) em src/ de produção) achou 8 ausentes:
--   - 6 nunca existiram (nem na linhagem, nem nos tipos gerados do banco
--     real): increment_ride_view_count, decrement_ride_seats,
--     increment_banner_views, increment_banner_clicks,
--     increment_promotion_usage e increment_metric;
--   - 2 existiam no banco real (constam de types.generated.ts) mas nunca
--     entraram na linhagem: resolve_point_to_location e
--     resolve_point_to_location_with_fallback.
-- (can_channel_publish_in_location, chamada via callLooseRpc, parecia
-- drift mas está definida e canônica desde 20260515090000 — a varredura
-- da spec prova; esta migration não a toca.)
-- Esta migration reconcilia 7 das 8. increment_metric fica de fora de
-- propósito: o único alvo provado é metrics_history (série temporal, sem
-- tabela de valor corrente na linhagem nem nos tipos) — inventar a
-- semântica de acúmulo seria chute; a spec da onda 12 trava a dívida.

-- Tabelas de drift: banners e promotions são usadas pelo app mas não
-- nasceram da linhagem (mesma classe das ondas 23/24 de pagamentos).
-- Sem banners, a migration falha nomeando a ausência. promotions não
-- existe em produção (medido em 26/12/2026) e não pode travar as outras
-- seis funções: increment_promotion_usage nasce em plpgsql, que só
-- resolve a tabela na chamada — sem ela, chamar falha com "relation does
-- not exist", como toda leitura administrativa de promoções. Nenhuma
-- criação de tabela é inventada aqui.
DO $$
BEGIN
  IF to_regclass('public.banners') IS NULL THEN
    RAISE EXCEPTION 'app_rpcs_reconcile_missing_table: public.banners';
  END IF;
END $$;

-- banners existe em produção sem os dois contadores que as RPCs abaixo
-- incrementam (medido em 26/12/2026); em SQL puro a função nem nasceria.
ALTER TABLE public.banners
  ADD COLUMN IF NOT EXISTS view_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS click_count integer NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- Contadores (escrita, definer): as leituras públicas que os
-- disparam (tracking público de corrida, banner público) não têm grant de
-- UPDATE nas tabelas; search_path travado e ACL explícita.
-- ---------------------------------------------------------------------------

-- security-authority: public-rpc public.increment_ride_view_count
-- Justificativa: contador público de visualização de corrida compartilhada; escrita limitada a +1 no contador, sem leitura de dados.
CREATE OR REPLACE FUNCTION public.increment_ride_view_count(ride_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.ride_requests
  SET share_view_count = share_view_count + 1
  WHERE id = ride_id;
$$;

REVOKE ALL ON FUNCTION public.increment_ride_view_count(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_ride_view_count(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.increment_ride_view_count(UUID) IS
  'Onda 12: incrementa share_view_count da corrida (tracking público). A função não existia; o app engolia o erro e a contagem nunca andava.';

-- available_seats tem CHECK (available_seats > 0) desde a fundação: o
-- decremento para no piso 1 em vez de violar a CHECK ou inventar 0.
-- security-authority: public-rpc public.decrement_ride_seats
-- Justificativa: decremento de assentos chamado pelo fluxo de reserva; guarda de autenticação e ACL estreitada na migration 20261212675000.
CREATE OR REPLACE FUNCTION public.decrement_ride_seats(ride_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.ride_requests
  SET available_seats = available_seats - 1
  WHERE id = ride_id
    AND available_seats > 1;
$$;

REVOKE ALL ON FUNCTION public.decrement_ride_seats(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decrement_ride_seats(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.decrement_ride_seats(UUID) IS
  'Onda 12: decrementa available_seats da corrida respeitando a CHECK (available_seats > 0); no piso, é no-op. A função não existia e o chamador lançava o erro.';

-- security-authority: public-rpc public.increment_banner_views
-- Justificativa: contador público de visualização de banner; escrita limitada a +1 no contador, sem leitura de dados.
CREATE OR REPLACE FUNCTION public.increment_banner_views(banner_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.banners
  SET view_count = COALESCE(view_count, 0) + 1
  WHERE id = banner_id;
$$;

REVOKE ALL ON FUNCTION public.increment_banner_views(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_banner_views(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.increment_banner_views(UUID) IS
  'Onda 12: incrementa view_count do banner (colunas do contrato do app). A função não existia; o app engolia o erro e o CTR nascia de contadores mortos.';

-- security-authority: public-rpc public.increment_banner_clicks
-- Justificativa: contador público de clique de banner; escrita limitada a +1 no contador, sem leitura de dados.
CREATE OR REPLACE FUNCTION public.increment_banner_clicks(banner_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.banners
  SET click_count = COALESCE(click_count, 0) + 1
  WHERE id = banner_id;
$$;

REVOKE ALL ON FUNCTION public.increment_banner_clicks(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_banner_clicks(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.increment_banner_clicks(UUID) IS
  'Onda 12: incrementa click_count do banner (colunas do contrato do app). A função não existia; o app engolia o erro.';

-- Limite: com usage_limit positivo gravado, o incremento para no limite
-- (a CHECK usage_count <= usage_limit das ondas de pagamentos não é
-- violada pela própria RPC); limite ausente/0 = sem teto conhecido.
-- security-authority: public-rpc public.increment_promotion_usage
-- Justificativa: incremento de uso de promoção chamado pela administração; guarda de admin e ACL estreitada na migration 20261212675000.
CREATE OR REPLACE FUNCTION public.increment_promotion_usage(promotion_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.promotions
  SET usage_count = COALESCE(usage_count, 0) + 1
  WHERE id = promotion_id
    AND (
      usage_limit IS NULL
      OR usage_limit <= 0
      OR COALESCE(usage_count, 0) < usage_limit
    );
END;
$$;

REVOKE ALL ON FUNCTION public.increment_promotion_usage(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_promotion_usage(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.increment_promotion_usage(UUID) IS
  'Onda 12: incrementa usage_count da promoção respeitando usage_limit positivo. A função não existia; incrementUsage devolvia false sempre.';

-- ---------------------------------------------------------------------------
-- Leituras (invoker, RLS vale), no padrão da onda 11 e da
-- rpc_match_district_by_point vigente.
-- ---------------------------------------------------------------------------

-- Contenção sobre o mesmo estoque da rpc_match_district_by_point vigente
-- (neighborhood_boundaries.geometry GeoJSON + locations), filtrando pelo
-- tipo pedido. O argumento chama target_location_type, como no banco real
-- (types.generated.ts): location_type colidiria com a coluna de saída da
-- RETURNS TABLE. O app passava location_type no payload — chamador
-- corrigido nesta onda, porque o PostgREST casa argumento por nome e a
-- chamada falharia mesmo com a função existindo.
-- As duas RPCs já existem em produção devolvendo confidence/distance_meters
-- como numeric; o Postgres não troca tipo de retorno em CREATE OR REPLACE.
-- São recriadas do zero (a de fallback primeiro, porque chama a outra) e
-- recebem os mesmos grants logo abaixo, na mesma transação.
DROP FUNCTION IF EXISTS public.resolve_point_to_location_with_fallback(DOUBLE PRECISION, DOUBLE PRECISION, TEXT);
DROP FUNCTION IF EXISTS public.resolve_point_to_location(DOUBLE PRECISION, DOUBLE PRECISION, TEXT);

-- security-authority: public-rpc public.resolve_point_to_location
-- Justificativa: leitura pública invoker de território ativo por contenção de ponto, RLS vale.
CREATE OR REPLACE FUNCTION public.resolve_point_to_location(
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  target_location_type TEXT DEFAULT 'district'
)
RETURNS TABLE (
  location_id UUID,
  location_name TEXT,
  location_slug TEXT,
  location_type TEXT,
  resolution_method TEXT,
  confidence DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    l.id,
    l.name,
    l.slug,
    l.type::TEXT,
    'boundary_containment'::TEXT,
    1.0::DOUBLE PRECISION
  FROM public.neighborhood_boundaries nb
  JOIN public.locations l
    ON l.id = nb.location_id
   AND l.type::TEXT = resolve_point_to_location.target_location_type
   AND l.status = 'active'
  WHERE nb.geometry IS NOT NULL
    AND jsonb_typeof(nb.geometry) = 'object'
    AND nb.geometry ? 'type'
    AND ST_Contains(
      ST_SetSRID(ST_GeomFromGeoJSON(nb.geometry::text), 4326),
      ST_SetSRID(ST_MakePoint(resolve_point_to_location.lng, resolve_point_to_location.lat), 4326)
    )
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_point_to_location(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_point_to_location(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO anon, authenticated;

COMMENT ON FUNCTION public.resolve_point_to_location(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) IS
  'Onda 12: reconcilia a RPC de drift. Resolve ponto para o território ativo do tipo pedido cujo boundary contém o ponto (confidence 1.0).';

-- Fallback: contenção primeiro; sem contenção, o território ativo do tipo
-- pedido com canonical_lat/canonical_lng mais próximo (confidence 0.5,
-- como documenta o GeospatialService), com a distância em metros.
-- security-authority: public-rpc public.resolve_point_to_location_with_fallback
-- Justificativa: leitura pública invoker de território ativo por contenção/proximidade, RLS vale.
CREATE OR REPLACE FUNCTION public.resolve_point_to_location_with_fallback(
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  target_location_type TEXT DEFAULT 'district'
)
RETURNS TABLE (
  location_id UUID,
  location_name TEXT,
  location_slug TEXT,
  location_type TEXT,
  resolution_method TEXT,
  confidence DOUBLE PRECISION,
  distance_meters DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT
    contained.location_id,
    contained.location_name,
    contained.location_slug,
    contained.location_type,
    contained.resolution_method,
    contained.confidence,
    0.0::DOUBLE PRECISION
  FROM public.resolve_point_to_location(
    resolve_point_to_location_with_fallback.lat,
    resolve_point_to_location_with_fallback.lng,
    resolve_point_to_location_with_fallback.target_location_type
  ) AS contained;

  IF FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.name,
    l.slug,
    l.type::TEXT,
    'proximity_fallback'::TEXT,
    0.5::DOUBLE PRECISION,
    ST_Distance(
      ST_SetSRID(ST_MakePoint(resolve_point_to_location_with_fallback.lng, resolve_point_to_location_with_fallback.lat), 4326)::geography,
      ST_SetSRID(ST_MakePoint(l.canonical_lng, l.canonical_lat), 4326)::geography
    )
  FROM public.locations l
  WHERE l.type::TEXT = resolve_point_to_location_with_fallback.target_location_type
    AND l.status = 'active'
    AND l.canonical_lat IS NOT NULL
    AND l.canonical_lng IS NOT NULL
  ORDER BY
    ST_Distance(
      ST_SetSRID(ST_MakePoint(resolve_point_to_location_with_fallback.lng, resolve_point_to_location_with_fallback.lat), 4326)::geography,
      ST_SetSRID(ST_MakePoint(l.canonical_lng, l.canonical_lat), 4326)::geography
    )
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_point_to_location_with_fallback(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_point_to_location_with_fallback(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO anon, authenticated;

COMMENT ON FUNCTION public.resolve_point_to_location_with_fallback(DOUBLE PRECISION, DOUBLE PRECISION, TEXT) IS
  'Onda 12: reconcilia a RPC de drift. Contenção (1.0) ou território mais próximo por canonical_lat/lng (0.5, com distance_meters).';

COMMIT;
