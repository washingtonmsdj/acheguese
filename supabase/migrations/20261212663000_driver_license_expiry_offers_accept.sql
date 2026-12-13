-- Motoboy onda 8: validade da CNH nos caminhos atomicos do servidor.
--
-- A onda 6 fechou os portoes do cliente/edge e a onda 7 o quadro de
-- disponiveis, mas tres funcoes do servidor ainda decidiam elegibilidade
-- sem ler driver_data.license_expiry:
--   1. public.mobility_list_driver_offers (G10) - o motoboy com a CNH
--      vencida no turno seguia recebendo ofertas exclusivas, do quadro
--      aberto e de reservas;
--   2. public.accept_ride_atomic (G6) - a primitiva atomica do aceite,
--      chamada por public.mobility_accept_ride_atomic (G7): escrita
--      direta via service_role aceitava a corrida sem conferir a CNH;
--   3. public.mobility_offer_driver_atomic (G6) - o auto-dispatch
--      oferecia a corrida a motorista com a CNH vencida.
--
-- Correcao: as tres definicoes sao republicadas verbatim a partir das
-- definicoes vigentes (G10 e G6), com o unico acrescimo do filtro
-- fail-closed junto dos demais filtros de elegibilidade:
--   license_expiry IS NOT NULL AND license_expiry >= CURRENT_DATE
-- license_expiry e DATE: vencida e anterior a hoje; o dia do vencimento
-- ainda vale - mesma semantica do puro resolveDriverLicenseExpiryState
-- (onda 6), do validador da onda 2 e do quadro da onda 7. NULL nao
-- entra: sem validade gravada, nao ha elegibilidade.
-- A resposta das funcoes nao devolve license_expiry (privacidade, G81):
-- a conferencia mora no servidor, dono do dado. Autoridade, formato de
-- resposta e ACLs intactos. Recuperacao do motoboy: atualizar a
-- validade pelos fluxos existentes (update_owned_driver_data, onda 2).

CREATE OR REPLACE FUNCTION public.mobility_list_driver_offers(
  p_actor_user_id uuid,
  p_driver_profile_id uuid,
  p_strategy text,
  p_limit integer DEFAULT 10,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_package_sizes text[] DEFAULT NULL,
  p_sort_by text DEFAULT 'created_at',
  p_ascending boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_driver_location_id uuid;
  v_driver_city_id uuid;
  v_can_do_rides boolean;
  v_can_do_delivery boolean;
  v_result jsonb;
BEGIN
  IF p_actor_user_id IS NULL OR p_driver_profile_id IS NULL THEN
    RAISE EXCEPTION 'Actor and driver profile are required'
      USING ERRCODE = '22023';
  END IF;

  IF p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN
    RAISE EXCEPTION 'Invalid dispatch strategy' USING ERRCODE = '22023';
  END IF;

  IF p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Offer limit out of range' USING ERRCODE = '22023';
  END IF;

  IF p_sort_by NOT IN ('created_at', 'suggested_price', 'departure_time') THEN
    RAISE EXCEPTION 'Invalid offer sort' USING ERRCODE = '22023';
  END IF;

  IF p_min_price IS NOT NULL AND p_min_price < 0 THEN
    RAISE EXCEPTION 'Invalid minimum price' USING ERRCODE = '22023';
  END IF;

  IF p_max_price IS NOT NULL AND p_max_price < 0 THEN
    RAISE EXCEPTION 'Invalid maximum price' USING ERRCODE = '22023';
  END IF;

  IF p_min_price IS NOT NULL
     AND p_max_price IS NOT NULL
     AND p_min_price > p_max_price
  THEN
    RAISE EXCEPTION 'Minimum price cannot exceed maximum price'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    profile.location_id,
    COALESCE(driver.can_do_rides, false),
    COALESCE(driver.can_do_delivery, false)
  INTO
    v_driver_location_id,
    v_can_do_rides,
    v_can_do_delivery
  FROM public.profiles profile
  JOIN public.driver_data driver
    ON driver.profile_id = profile.id
  JOIN public.driver_availability availability
    ON availability.profile_id = profile.id
  WHERE profile.id = p_driver_profile_id
    AND profile.user_id = p_actor_user_id
    AND profile.profile_type = 'driver'
    AND profile.is_active = true
    AND NOT (
      (COALESCE(profile.is_suspended, false) OR COALESCE(profile.suspended, false))
      AND (profile.suspended_until IS NULL OR profile.suspended_until > v_now)
    )
    AND driver.is_verified = true
    AND driver.subscription_active = true
    AND driver.license_expiry IS NOT NULL
    AND driver.license_expiry >= CURRENT_DATE
    AND availability.is_online = true
    AND availability.is_available = true
    AND availability.active_ride_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Eligible online driver profile required'
      USING ERRCODE = '42501';
  END IF;

  IF p_strategy = 'open_board' AND v_can_do_delivery IS NOT TRUE THEN
    RAISE EXCEPTION 'Delivery capability required' USING ERRCODE = '42501';
  END IF;

  IF p_strategy = 'exclusive_offer' AND v_can_do_rides IS NOT TRUE THEN
    RAISE EXCEPTION 'Ride capability required' USING ERRCODE = '42501';
  END IF;

  v_driver_city_id := private.mobility_operational_city_id(v_driver_location_id);
  IF v_driver_city_id IS NULL THEN
    RAISE EXCEPTION 'Driver operational city is required'
      USING ERRCODE = '42501';
  END IF;

  WITH candidates AS (
    SELECT
      ride.id,
      ride.origin,
      ride.destination,
      ride.origin_lat,
      ride.origin_lng,
      ride.destination_lat,
      ride.destination_lng,
      ride.suggested_price,
      ride.payment_method,
      ride.created_at,
      ride.driver_assigned_at,
      ride.departure_time,
      ride.ride_mode,
      ride.passenger_profile_id,
      ride.driver_profile_id,
      ride.package_size,
      ride.package_description,
      ride.source_type,
      ride.source_id,
      ride.status,
      decision.value ->> 'risk_level' AS risk_level,
      decision.value ->> 'dispatch_policy' AS dispatch_policy
    FROM public.ride_requests ride
    CROSS JOIN LATERAL (
      SELECT private.build_trust_policy_decision(
        ride.passenger_profile_id,
        'customer'::public.trust_actor_role
      ) AS value
    ) decision
    WHERE ride.passenger_profile_id IS NOT NULL
      AND ride.pickup_location_id IS NOT NULL
      AND private.mobility_operational_city_id(ride.pickup_location_id)
          = v_driver_city_id
      AND (
        (ride.ride_mode = 'ride' AND v_can_do_rides = true)
        OR (ride.ride_mode = 'motoboy' AND v_can_do_delivery = true)
      )
      AND (
        (
          p_strategy = 'exclusive_offer'
          AND ride.driver_profile_id = p_driver_profile_id
          AND ride.status = 'driver_assigned'
          AND ride.driver_accepted_at IS NULL
          AND ride.ride_mode = 'ride'
        )
        OR
        (
          p_strategy = 'open_board'
          AND ride.driver_profile_id IS NULL
          AND ride.status IN ('pending', 'requested', 'searching_driver')
          AND ride.ride_mode = 'motoboy'
          AND (
            ride.departure_time IS NULL
            OR ride.departure_time < v_now + INTERVAL '2 hours'
          )
        )
        OR
        (
          p_strategy = 'reservation_board'
          AND ride.driver_profile_id IS NULL
          AND ride.status IN ('pending', 'requested', 'searching_driver')
          AND ride.departure_time >= v_now + INTERVAL '2 hours'
          AND ride.departure_time <= v_now + INTERVAL '7 days'
        )
      )
      AND (p_min_price IS NULL OR ride.suggested_price >= p_min_price)
      AND (p_max_price IS NULL OR ride.suggested_price <= p_max_price)
      AND (
        p_package_sizes IS NULL
        OR pg_catalog.cardinality(p_package_sizes) = 0
        OR ride.package_size = ANY(p_package_sizes)
      )
  ),
  ordered AS (
    SELECT *
    FROM candidates
    ORDER BY
      CASE WHEN p_sort_by = 'created_at' AND p_ascending
        THEN created_at END ASC,
      CASE WHEN p_sort_by = 'created_at' AND NOT p_ascending
        THEN created_at END DESC,
      CASE WHEN p_sort_by = 'suggested_price' AND p_ascending
        THEN suggested_price END ASC,
      CASE WHEN p_sort_by = 'suggested_price' AND NOT p_ascending
        THEN suggested_price END DESC,
      CASE WHEN p_sort_by = 'departure_time' AND p_ascending
        THEN departure_time END ASC,
      CASE WHEN p_sort_by = 'departure_time' AND NOT p_ascending
        THEN departure_time END DESC,
      created_at DESC,
      id
    LIMIT p_limit
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', offer.id,
        'origin', offer.origin,
        'destination', offer.destination,
        'origin_lat', offer.origin_lat,
        'origin_lng', offer.origin_lng,
        'destination_lat', offer.destination_lat,
        'destination_lng', offer.destination_lng,
        'suggested_price', offer.suggested_price,
        'payment_method', offer.payment_method,
        'created_at', offer.created_at,
        'driver_assigned_at', offer.driver_assigned_at,
        'scheduled_for', offer.departure_time,
        'ride_mode', offer.ride_mode,
        'passenger_profile_id', offer.passenger_profile_id,
        'driver_profile_id', offer.driver_profile_id,
        'package_size', offer.package_size,
        'package_description', offer.package_description,
        'source_type', offer.source_type,
        'source_id', offer.source_id,
        'status', offer.status,
        'risk_level', offer.risk_level,
        'dispatch_policy', offer.dispatch_policy
      )
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM ordered offer;

  RETURN pg_catalog.jsonb_build_object('offers', v_result);
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_list_driver_offers(
  uuid, uuid, text, integer, numeric, numeric, text[], text, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_list_driver_offers(
  uuid, uuid, text, integer, numeric, numeric, text[], text, boolean
) TO service_role;

CREATE OR REPLACE FUNCTION public.accept_ride_atomic(
  p_ride_id uuid,
  p_driver_profile_id uuid,
  p_strategy text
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
  v_rows integer := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'service_role or postgres session is required' USING ERRCODE = '42501';
  END IF;

  IF p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'invalid_strategy',
      'error', 'Unknown dispatch strategy'
    );
  END IF;

  SELECT request.*
  INTO v_ride
  FROM public.ride_requests request
  WHERE request.id = p_ride_id
  FOR UPDATE NOWAIT;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'not_found',
      'error', 'Ride not found'
    );
  END IF;

  IF v_ride.ride_mode NOT IN ('ride', 'motoboy') THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'invalid_ride_mode',
      'error', 'Ride mode is not operational'
    );
  END IF;

  IF v_ride.driver_accepted_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'already_accepted',
      'error', 'Ride already accepted by another driver'
    );
  END IF;

  IF p_strategy = 'exclusive_offer' THEN
    IF v_ride.status <> 'driver_assigned' THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'invalid_state',
        'error', 'Exclusive offer is no longer assigned'
      );
    END IF;

    IF v_ride.driver_profile_id IS DISTINCT FROM p_driver_profile_id THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'not_assigned',
        'error', 'Ride assigned to another driver'
      );
    END IF;
  ELSE
    IF v_ride.status NOT IN ('pending', 'requested', 'searching_driver') THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'invalid_state',
        'error', 'Open offer is no longer available'
      );
    END IF;

    IF v_ride.driver_profile_id IS NOT NULL THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'already_assigned',
        'error', 'Ride already assigned to another driver'
      );
    END IF;
  END IF;

  PERFORM 1
  FROM public.driver_availability availability
  WHERE availability.profile_id = p_driver_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'not_eligible',
      'error', 'Driver availability not found'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles profile
    JOIN public.driver_data driver
      ON driver.profile_id = profile.id
    JOIN public.driver_availability availability
      ON availability.profile_id = profile.id
    WHERE profile.id = p_driver_profile_id
      AND profile.is_active = true
      AND profile.is_suspended = false
      AND driver.is_verified = true
      AND driver.subscription_active = true
      AND driver.license_expiry IS NOT NULL
      AND driver.license_expiry >= CURRENT_DATE
      AND availability.is_online = true
      AND availability.is_available = true
      AND availability.active_ride_id IS NULL
      AND (
        (v_ride.ride_mode = 'motoboy' AND driver.can_do_delivery = true)
        OR
        (v_ride.ride_mode = 'ride' AND driver.can_do_rides = true)
      )
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'not_eligible',
      'error', 'Driver is not eligible for this ride mode'
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ride_requests active
    WHERE active.driver_profile_id = p_driver_profile_id
      AND active.id <> p_ride_id
      AND active.status IN (
        'driver_assigned',
        'driver_accepted',
        'driver_arriving',
        'driver_on_the_way',
        'driver_arrived',
        'passenger_on_board',
        'passenger_boarded',
        'in_progress',
        'pickup_confirmed',
        'in_delivery',
        'delivered'
      )
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'driver_busy',
      'error', 'Driver already has an active or reserved ride'
    );
  END IF;

  UPDATE public.driver_availability availability
  SET is_available = false,
      active_ride_id = p_ride_id,
      busy_since = v_now,
      active_ride_mode = v_ride.ride_mode,
      last_seen_at = v_now,
      updated_at = v_now
  WHERE availability.profile_id = p_driver_profile_id
    AND availability.is_online = true
    AND availability.is_available = true
    AND availability.active_ride_id IS NULL;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'driver_busy',
      'error', 'Driver availability changed during acceptance'
    );
  END IF;

  UPDATE public.ride_requests request
  SET driver_profile_id = p_driver_profile_id,
      driver_accepted_at = v_now,
      status = 'driver_accepted',
      updated_at = v_now
  WHERE request.id = p_ride_id;

  UPDATE public.ride_dispatch_audit dispatch
  SET status = 'accepted',
      responded_at = COALESCE(dispatch.responded_at, v_now),
      updated_at = v_now
  WHERE dispatch.id = (
    SELECT latest.id
    FROM public.ride_dispatch_audit latest
    WHERE latest.ride_id = p_ride_id
      AND latest.driver_profile_id = p_driver_profile_id
      AND latest.status = 'pending'
    ORDER BY latest.created_at DESC, latest.id DESC
    LIMIT 1
  );

  INSERT INTO public.ride_state_audit (
    ride_id, from_state, to_state, changed_by, reason, metadata, created_at
  ) VALUES (
    p_ride_id,
    v_ride.status,
    'driver_accepted',
    p_driver_profile_id::text,
    'Driver accepted via ' || p_strategy || ' strategy',
    pg_catalog.jsonb_build_object(
      'strategy', p_strategy,
      'ride_mode', v_ride.ride_mode,
      'accepted_at', v_now
    ),
    v_now
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'reason', 'accepted',
    'accepted_at', v_now,
    'ride_mode', v_ride.ride_mode
  );

EXCEPTION
  WHEN lock_not_available THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'concurrent_access',
      'error', 'Ride is being changed by another operation'
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_ride_atomic(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_ride_atomic(uuid, uuid, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.mobility_offer_driver_atomic(
  p_ride_id uuid,
  p_driver_profile_id uuid,
  p_attempt_number integer,
  p_timeout_at timestamptz,
  p_reason text DEFAULT 'Driver assigned by auto-dispatch'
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

  IF p_attempt_number IS NULL OR p_attempt_number < 1 THEN
    RAISE EXCEPTION 'attempt number must be positive' USING ERRCODE = '22023';
  END IF;

  IF p_timeout_at IS NULL OR p_timeout_at <= v_now THEN
    RAISE EXCEPTION 'timeout_at must be in the future' USING ERRCODE = '22023';
  END IF;

  SELECT request.*
  INTO v_ride
  FROM public.ride_requests request
  WHERE request.id = p_ride_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'not_found');
  END IF;

  IF v_ride.status <> 'searching_driver' OR v_ride.driver_profile_id IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'success', false,
      'reason', 'state_changed',
      'status', v_ride.status
    );
  END IF;

  IF v_ride.ride_mode NOT IN ('ride', 'motoboy') THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'invalid_ride_mode');
  END IF;

  PERFORM 1
  FROM public.driver_availability availability
  WHERE availability.profile_id = p_driver_profile_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'not_eligible');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles profile
    JOIN public.driver_data driver ON driver.profile_id = profile.id
    JOIN public.driver_availability availability ON availability.profile_id = profile.id
    WHERE profile.id = p_driver_profile_id
      AND profile.is_active = true
      AND profile.is_suspended = false
      AND driver.is_verified = true
      AND driver.subscription_active = true
      AND driver.license_expiry IS NOT NULL
      AND driver.license_expiry >= CURRENT_DATE
      AND availability.is_online = true
      AND availability.is_available = true
      AND availability.active_ride_id IS NULL
      AND (
        (v_ride.ride_mode = 'motoboy' AND driver.can_do_delivery = true)
        OR
        (v_ride.ride_mode = 'ride' AND driver.can_do_rides = true)
      )
  ) THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'not_eligible');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ride_requests active
    WHERE active.driver_profile_id = p_driver_profile_id
      AND active.id <> p_ride_id
      AND active.status IN (
        'driver_assigned','driver_accepted','driver_arriving','driver_on_the_way',
        'driver_arrived','passenger_on_board','passenger_boarded','in_progress',
        'pickup_confirmed','in_delivery','delivered'
      )
  ) THEN
    RETURN pg_catalog.jsonb_build_object('success', false, 'reason', 'driver_busy');
  END IF;

  UPDATE public.ride_requests request
  SET driver_profile_id = p_driver_profile_id,
      driver_assigned_at = v_now,
      driver_accepted_at = NULL,
      status = 'driver_assigned',
      updated_at = v_now
  WHERE request.id = p_ride_id;

  INSERT INTO public.ride_dispatch_audit (
    ride_id, driver_profile_id, attempt_number, offered_at,
    timeout_at, status, created_at, updated_at
  ) VALUES (
    p_ride_id, p_driver_profile_id, p_attempt_number, v_now,
    p_timeout_at, 'pending', v_now, v_now
  );

  INSERT INTO public.ride_state_audit (
    ride_id, from_state, to_state, changed_by, reason, metadata, created_at
  ) VALUES (
    p_ride_id,
    'searching_driver',
    'driver_assigned',
    'system',
    NULLIF(pg_catalog.left(COALESCE(p_reason, ''), 1000), ''),
    pg_catalog.jsonb_build_object(
      'driver_profile_id', p_driver_profile_id,
      'attempt_number', p_attempt_number,
      'timeout_at', p_timeout_at,
      'ride_mode', v_ride.ride_mode
    ),
    v_now
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'reason', 'assigned',
    'driver_profile_id', p_driver_profile_id,
    'attempt_number', p_attempt_number,
    'assigned_at', v_now
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_offer_driver_atomic(
  uuid, uuid, integer, timestamptz, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_offer_driver_atomic(
  uuid, uuid, integer, timestamptz, text
) TO service_role;

COMMENT ON FUNCTION public.mobility_list_driver_offers(
  uuid, uuid, text, integer, numeric, numeric, text[], text, boolean
) IS
  'Service-only driver offer read model. Enforces ownership, eligibility (including a current driver license), online availability and same operational city before returning ride/trust offer data.';
