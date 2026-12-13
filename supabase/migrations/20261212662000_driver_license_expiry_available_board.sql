-- Motoboy onda 7: o quadro de motoristas disponiveis passa a conferir a
-- validade atual da CNH.
--
-- A onda 6 fechou os portoes operacionais (ficar online/disponivel,
-- aceitar corrida, elegibilidade de oferta, edge), mas a RPC do quadro
-- (G11, 20260909165308) nao foi redefinida: ela filtra verificacao,
-- assinatura, disponibilidade e frescor do last_seen, porem nunca le
-- driver_data.license_expiry. Um motoboy ja disponivel cuja CNH vence
-- no meio do turno continuava aparecendo no quadro ate a
-- disponibilidade expirar -- e podia ser escolhido para dispatch e
-- para o handoff de entrega falhada, que consome a mesma RPC.
--
-- Correcao na raiz: esta migration redefine a funcao com o filtro de
-- validade junto dos demais filtros de elegibilidade do candidato:
--   license_expiry IS NOT NULL AND license_expiry >= CURRENT_DATE
-- license_expiry e DATE: vencida e anterior a hoje; o dia do
-- vencimento ainda vale (mesma semantica do puro
-- resolveDriverLicenseExpiryState da onda 6 e do validador do servidor
-- da onda 2). Ausente (NULL) e fail-closed: sem validade gravada, o
-- motorista nao entra no quadro. Nenhum outro comportamento da G11
-- muda: autoridade do solicitante/admin, cidade operacional, modo,
-- trust, raio, frescor e o formato da resposta sao os mesmos.
--
-- A mesma classe existia em get_driver_dispatch_summaries
-- (20260825143057): o resumo de dispatch de motoristas atualmente
-- disponiveis tambem nao conferia a validade. Sem caller vivo no
-- cliente hoje, mas a funcao segue concedida a authenticated e e, por
-- desenho, um recorte do quadro -- ganha o mesmo filtro para a classe
-- nao reabrir por essa porta.

CREATE OR REPLACE FUNCTION public.mobility_find_available_drivers_for_ride(
  p_actor_user_id uuid,
  p_ride_id uuid,
  p_radius_km numeric DEFAULT 15,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_ride public.ride_requests%ROWTYPE;
  v_pickup_city_id uuid;
  v_result jsonb;
BEGIN
  IF p_actor_user_id IS NULL OR p_ride_id IS NULL THEN
    RAISE EXCEPTION 'Actor and ride are required' USING ERRCODE = '22023';
  END IF;

  IF p_radius_km IS NULL OR p_radius_km <= 0 OR p_radius_km > 100 THEN
    RAISE EXCEPTION 'Invalid dispatch radius' USING ERRCODE = '22023';
  END IF;

  IF p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Driver result limit out of range' USING ERRCODE = '22023';
  END IF;

  SELECT ride.*
  INTO v_ride
  FROM public.ride_requests ride
  WHERE ride.id = p_ride_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ride not found' USING ERRCODE = '22023';
  END IF;

  IF v_ride.driver_profile_id IS NOT NULL
     OR v_ride.status NOT IN ('pending', 'requested', 'searching_driver')
  THEN
    RAISE EXCEPTION 'Ride is not eligible for driver discovery'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (
    EXISTS (
      SELECT 1
      FROM public.profiles profile
      WHERE profile.id = v_ride.passenger_profile_id
        AND profile.user_id = p_actor_user_id
    )
    OR COALESCE(private.is_admin(p_actor_user_id), false)
  ) THEN
    RAISE EXCEPTION 'Ride requester or admin authority required'
      USING ERRCODE = '42501';
  END IF;

  IF v_ride.pickup_location_id IS NULL
     OR v_ride.origin_lat IS NULL
     OR v_ride.origin_lng IS NULL
  THEN
    RAISE EXCEPTION 'Ride pickup territory and coordinates are required'
      USING ERRCODE = '42501';
  END IF;

  v_pickup_city_id := private.mobility_operational_city_id(
    v_ride.pickup_location_id
  );
  IF v_pickup_city_id IS NULL THEN
    RAISE EXCEPTION 'Ride operational city is required'
      USING ERRCODE = '42501';
  END IF;

  WITH candidates AS (
    SELECT
      profile.id AS profile_id,
      driver.rating,
      availability.current_lat,
      availability.current_lng,
      availability.last_seen_at,
      (
        public.ST_DistanceSphere(
          public.ST_MakePoint(
            availability.current_lng,
            availability.current_lat
          ),
          public.ST_MakePoint(
            v_ride.origin_lng::double precision,
            v_ride.origin_lat::double precision
          )
        ) / 1000.0
      )::numeric AS distance_km,
      private.build_trust_policy_decision(
        profile.id,
        CASE
          WHEN v_ride.ride_mode = 'motoboy'
            THEN 'courier'::public.trust_actor_role
          ELSE 'driver'::public.trust_actor_role
        END
      ) AS trust_decision
    FROM public.profiles profile
    JOIN public.driver_data driver
      ON driver.profile_id = profile.id
    JOIN public.driver_availability availability
      ON availability.profile_id = profile.id
    WHERE profile.profile_type = 'driver'
      AND profile.user_id <> (
        SELECT passenger.user_id
        FROM public.profiles passenger
        WHERE passenger.id = v_ride.passenger_profile_id
      )
      AND profile.is_active = true
      AND NOT (
        (COALESCE(profile.is_suspended, false) OR COALESCE(profile.suspended, false))
        AND (
          profile.suspended_until IS NULL
          OR profile.suspended_until > pg_catalog.now()
        )
      )
      AND private.mobility_operational_city_id(profile.location_id)
          = v_pickup_city_id
      AND driver.is_verified = true
      AND driver.subscription_active = true
      AND driver.license_expiry IS NOT NULL
      AND driver.license_expiry >= CURRENT_DATE
      AND (
        (v_ride.ride_mode = 'motoboy' AND driver.can_do_delivery = true)
        OR (v_ride.ride_mode = 'ride' AND driver.can_do_rides = true)
      )
      AND availability.is_online = true
      AND availability.is_available = true
      AND availability.active_ride_id IS NULL
      AND availability.current_lat IS NOT NULL
      AND availability.current_lng IS NOT NULL
      AND availability.last_seen_at IS NOT NULL
      AND availability.last_seen_at >= pg_catalog.now() - INTERVAL '5 minutes'
  ),
  eligible AS (
    SELECT *
    FROM candidates
    WHERE distance_km <= p_radius_km
      AND COALESCE(trust_decision ->> 'dispatch_policy', '')
          <> 'block_until_admin_review'
    ORDER BY distance_km ASC, rating DESC NULLS LAST, profile_id
    LIMIT p_limit
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'profile_id', candidate.profile_id,
        'distance_km', candidate.distance_km,
        'rating', candidate.rating,
        'current_lat', candidate.current_lat,
        'current_lng', candidate.current_lng,
        'last_seen_at', candidate.last_seen_at,
        'risk_level', candidate.trust_decision ->> 'risk_level',
        'dispatch_policy', candidate.trust_decision ->> 'dispatch_policy'
      )
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM eligible candidate;

  RETURN pg_catalog.jsonb_build_object('drivers', v_result);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_find_available_drivers_for_ride(
  uuid, uuid, numeric, integer
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_find_available_drivers_for_ride(
  uuid, uuid, numeric, integer
) TO service_role;

COMMENT ON FUNCTION public.mobility_find_available_drivers_for_ride(
  uuid, uuid, numeric, integer
) IS
  'Service-only dispatch discovery for one requester-owned ride. Filters by mode, verification, current driver license expiry, subscription, availability freshness, trust, radius and operational city.';

CREATE OR REPLACE FUNCTION public.get_driver_dispatch_summaries(
  p_profile_ids uuid[]
)
RETURNS TABLE (
  profile_id uuid,
  rating numeric,
  can_do_delivery boolean,
  can_do_rides boolean,
  is_verified boolean,
  subscription_active boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(array_length(p_profile_ids, 1), 0) > 100 THEN
    RAISE EXCEPTION 'too many driver profiles requested' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    dd.profile_id,
    dd.rating,
    dd.can_do_delivery,
    dd.can_do_rides,
    dd.is_verified,
    dd.subscription_active
  FROM public.driver_data AS dd
  JOIN public.driver_availability AS da
    ON da.profile_id = dd.profile_id
  WHERE dd.profile_id = ANY(COALESCE(p_profile_ids, ARRAY[]::uuid[]))
    AND da.is_online = true
    AND da.is_available = true
    AND da.active_ride_id IS NULL
    AND dd.license_expiry IS NOT NULL
    AND dd.license_expiry >= CURRENT_DATE;
END;
$$;

REVOKE ALL ON FUNCTION public.get_driver_dispatch_summaries(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_driver_dispatch_summaries(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_driver_dispatch_summaries(uuid[]) TO authenticated;
