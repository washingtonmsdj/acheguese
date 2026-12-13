-- Motoboy onda 9: expirar o dispatch fecha o mesmo agregado terminal da
-- transicao canonica (G18/G19/G19B, vigente em 20260916093913).
--
-- A definicao vigente do expire (G6, 20260909132916) divergia da transicao
-- canonica em tres pontos de consistencia de estado:
--   1. Nao cancelava ride_offers abertas (pending/sent) — a corrida
--      expirada seguia com oferta aberta, o que a transicao nao permite.
--   2. So marcava timeout na ultima dispatch_audit pendente do motorista
--      atribuido e so em driver_assigned — em searching_driver (ofertas
--      abertas a varios motoristas) e nas pendentes de outros motoristas
--      o dispatch ficava 'pending' para sempre. A transicao fecha TODAS
--      as pendentes da corrida (timeout quando o destino e expired).
--   3. Liberava o motorista com is_available = is_online, sem o
--      invariante de coordenadas frescas da G19B, sem limpar busy_since
--      e sem atualizar last_seen_at — motorista online sem localizacao
--      fresca voltava "disponivel" e o busy_since ficava orfao.
--
-- Esta migration republica a funcao com o fechamento terminal identico
-- ao da transicao canonica. Autoridade (service_role/postgres), estados
-- de origem aceitos, retorno e auditoria de estado nao mudam.

CREATE OR REPLACE FUNCTION public.mobility_expire_dispatch_atomic(
  p_ride_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_ride public.ride_requests%ROWTYPE;
  v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'service_role or postgres session is required' USING ERRCODE = '42501';
  END IF;

  SELECT request.*
  INTO v_ride
  FROM public.ride_requests request
  WHERE request.id = p_ride_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_ride.status NOT IN ('searching_driver', 'driver_assigned') THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'state_changed',
      'status', v_ride.status
    );
  END IF;

  -- Fecha TODAS as ofertas de dispatch pendentes da corrida (a transicao
  -- canonica faz o mesmo no destino expired), nao so a ultima do
  -- motorista atribuido: em searching_driver ha pendentes de varios.
  UPDATE public.ride_dispatch_audit dispatch
  SET status = 'timeout',
      responded_at = COALESCE(dispatch.responded_at, v_now),
      updated_at = v_now
  WHERE dispatch.ride_id = p_ride_id
    AND dispatch.status = 'pending';

  -- Libera o motorista atribuido com o invariante canonico da G19B:
  -- disponivel de novo so se online E com coordenadas frescas; a posse
  -- da corrida (active_ride_id/active_ride_mode/busy_since) sempre limpa.
  IF v_ride.driver_profile_id IS NOT NULL THEN
    UPDATE public.driver_availability availability
    SET is_available = (
          availability.is_online
          AND availability.current_lat IS NOT NULL
          AND availability.current_lng IS NOT NULL
          AND availability.last_location_update IS NOT NULL
          AND availability.last_location_update >= v_now - interval '5 minutes'
        ),
        active_ride_id = NULL,
        busy_since = NULL,
        active_ride_mode = NULL,
        last_seen_at = CASE
          WHEN availability.is_online THEN v_now
          ELSE availability.last_seen_at
        END,
        updated_at = v_now
    WHERE availability.profile_id = v_ride.driver_profile_id
      AND availability.active_ride_id = p_ride_id;
  END IF;

  UPDATE public.ride_requests request
  SET status = 'expired',
      updated_at = v_now
  WHERE request.id = p_ride_id;

  -- Nenhuma corrida terminal fica com oferta aberta (G18).
  UPDATE public.ride_offers offer
  SET status = 'cancelled',
      updated_at = v_now
  WHERE offer.ride_id = p_ride_id
    AND offer.status IN ('pending', 'sent');

  INSERT INTO public.ride_state_audit (
    ride_id, from_state, to_state, changed_by, reason, metadata, created_at
  ) VALUES (
    p_ride_id,
    v_ride.status,
    'expired',
    'system',
    NULLIF(pg_catalog.left(COALESCE(p_reason, ''), 1000), ''),
    pg_catalog.jsonb_build_object(
      'driver_profile_id', v_ride.driver_profile_id,
      'expired_at', v_now
    ),
    v_now
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'reason', 'expired',
    'from_state', v_ride.status,
    'ride_id', p_ride_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_expire_dispatch_atomic(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_expire_dispatch_atomic(uuid, text)
  TO service_role;

COMMENT ON FUNCTION public.mobility_expire_dispatch_atomic(uuid, text) IS
  'Server-owned dispatch expiration command. Atomically times out every pending dispatch offer, cancels open ride offers, releases the assigned driver under the canonical fresh-location invariant, expires the ride and records state audit.';
