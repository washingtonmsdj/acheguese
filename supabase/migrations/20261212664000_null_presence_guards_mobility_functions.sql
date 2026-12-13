-- Motoboy onda 11: portao de presenca (IS NULL) nos guardas de conjunto
-- das funcoes de mobilidade -- a mesma classe da onda 10, agora na
-- auditoria geral das funcoes de mobilidade.
--
-- Em PL/pgSQL, `NULL NOT IN (...)` resulta NULL e o IF nao dispara
-- (idem `NULL NOT BETWEEN`): o guarda de conjunto sozinho nao recusa
-- ausencia. A onda 10 fechou isso nos campos obrigatorios do
-- fail_delivery; esta onda audita os demais guardas NOT IN das funcoes
-- de mobilidade e fecha os quatro que tinham efeito real:
--
--   1. public.accept_ride_atomic (vigente onda 8): p_strategy NULL
--      atravessava o guarda e caia no ramo ELSE -- a semantica de
--      quadro aberto executava o aceite sem estrategia declarada.
--   2. public.mobility_list_driver_offers (vigente onda 8): p_limit
--      NULL atravessava o `NOT BETWEEN 1 AND 50` e virava `LIMIT NULL`
--      (sem limite) na consulta; p_strategy/p_sort_by NULL tambem
--      atravessavam os guardas (resultado vazio/ordenacao padrao a
--      jusante -- fail-closed, mas com o guarda desonesto).
--   3. public.mobility_create_delivery_atomic (vigente
--      20260916104609): p_source_type NULL atravessava o guarda e o
--      requisito de source_id dos nao-passageiros -- a entrega nascia
--      sem origem (source_type NULL); p_package_size NULL vencia o
--      DEFAULT 'small' e nascia NULL.
--   4. public.mobility_update_driver_availability (vigente G8):
--      p_action NULL atravessava o guarda e caia no ramo ELSE -- o
--      heartbeat: retornava success=true e gravava last_seen_at, ou
--      seja, acao ausente era tratada como acao valida.
--
-- Correcao: as quatro definicoes sao republicadas verbatim a partir
-- das vigentes, com o unico acrescimo de `IS NULL OR` nos guardas
-- (diff mecanico conferido em teste). Autoridade, conjuntos validos,
-- formato de resposta e ACLs intactos; nenhum arquivo de cliente muda.
--
-- Auditados e LIMPOS, sem toque (provado na trava da onda):
--   - mobility_update_failed_delivery_resolution_atomic (G16): o
--     guarda de resolution_status ja tem portao (`IS NOT NULL AND`).
--   - private.mobility_driver_identity_error (onda 2): as variaveis
--     sao normalizadas com COALESCE(...,'') antes dos NOT IN -- ''
--     nao pertence aos conjuntos e o guarda dispara.
--   - private.claim_matching_mobility_price_quote: p_mode NULL nao
--     casa nenhuma linha no SELECT e o NOT FOUND recusa (fail-closed).
--   - Guardas sobre colunas da linha (v_ride.status, v_ride.ride_mode
--     em accept/offer/expire/redispatch): status e ride_mode sao
--     NOT NULL na tabela -- o guarda de conjunto basta.
--   - mobility_create_ride_atomic: p_available_seats ja tem portao
--     explicito (`IS NULL OR < 1 OR > 8`).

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

  IF p_strategy IS NULL OR p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN
    RAISE EXCEPTION 'Invalid dispatch strategy' USING ERRCODE = '22023';
  END IF;

  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Offer limit out of range' USING ERRCODE = '22023';
  END IF;

  IF p_sort_by IS NULL OR p_sort_by NOT IN ('created_at', 'suggested_price', 'departure_time') THEN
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

  IF p_strategy IS NULL OR p_strategy NOT IN ('exclusive_offer', 'open_board', 'reservation_board') THEN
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

CREATE OR REPLACE FUNCTION public.mobility_create_delivery_atomic(
  p_quote_id uuid,
  p_source_type text,
  p_source_id uuid,
  p_recipient_name text,
  p_recipient_phone text DEFAULT NULL::text,
  p_delivery_notes text DEFAULT NULL::text,
  p_package_description text DEFAULT NULL::text,
  p_package_size text DEFAULT 'small'::text,
  p_origin text DEFAULT NULL::text,
  p_destination text DEFAULT NULL::text,
  p_observation text DEFAULT NULL::text,
  p_payment_method text DEFAULT NULL::text,
  p_departure_time timestamptz DEFAULT NULL::timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private', 'pg_temp'
SET statement_timeout TO '7s'
AS $function$
DECLARE
  v_ride_id uuid;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_pin_required boolean := false;
  v_quote public.mobility_price_quotes%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'service_role or postgres session is required' USING ERRCODE = '42501';
  END IF;
  IF p_quote_id IS NULL THEN
    RAISE EXCEPTION 'mobility price quote id is required' USING ERRCODE = '22023';
  END IF;
  IF p_source_type IS NULL OR p_source_type NOT IN ('passenger','business','gastronomy','service') THEN
    RAISE EXCEPTION 'invalid source type' USING ERRCODE = '22023';
  END IF;
  IF p_source_type <> 'passenger' AND p_source_id IS NULL THEN
    RAISE EXCEPTION 'source id is required' USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.btrim(COALESCE(p_recipient_name, '')) = '' THEN
    RAISE EXCEPTION 'recipient name is required' USING ERRCODE = '22023';
  END IF;
  IF p_package_size IS NULL OR p_package_size NOT IN ('small','medium','large') THEN
    RAISE EXCEPTION 'invalid package size' USING ERRCODE = '22023';
  END IF;

  SELECT quote.*
  INTO v_quote
  FROM public.mobility_price_quotes quote
  WHERE quote.id = p_quote_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'mobility price quote not found' USING ERRCODE = 'P0002';
  END IF;

  v_quote := private.require_mobility_price_quote(
    v_quote.id,
    v_quote.passenger_profile_id,
    'motoboy',
    v_quote.pickup_address_id,
    v_quote.dropoff_address_id,
    v_quote.pickup_location_id,
    v_quote.dropoff_location_id,
    v_quote.origin_lat,
    v_quote.origin_lng,
    v_quote.destination_lat,
    v_quote.destination_lng
  );

  INSERT INTO public.ride_requests (
    passenger_profile_id,
    pickup_address_id,
    dropoff_address_id,
    pickup_location_id,
    dropoff_location_id,
    pricing_quote_id,
    status,
    ride_mode,
    source_type,
    source_id,
    recipient_name,
    recipient_phone,
    delivery_notes,
    package_description,
    package_size,
    origin,
    destination,
    origin_lat,
    origin_lng,
    destination_lat,
    destination_lng,
    suggested_price,
    observation,
    payment_method,
    departure_time,
    created_at,
    updated_at
  ) VALUES (
    v_quote.passenger_profile_id,
    v_quote.pickup_address_id,
    v_quote.dropoff_address_id,
    v_quote.pickup_location_id,
    v_quote.dropoff_location_id,
    v_quote.id,
    'requested',
    'motoboy',
    p_source_type,
    p_source_id,
    pg_catalog.left(pg_catalog.btrim(p_recipient_name), 200),
    NULLIF(pg_catalog.left(COALESCE(p_recipient_phone, ''), 80), ''),
    NULLIF(pg_catalog.left(COALESCE(p_delivery_notes, ''), 1000), ''),
    NULLIF(pg_catalog.left(COALESCE(p_package_description, ''), 1000), ''),
    p_package_size,
    NULLIF(pg_catalog.left(COALESCE(p_origin, ''), 500), ''),
    NULLIF(pg_catalog.left(COALESCE(p_destination, ''), 500), ''),
    v_quote.origin_lat,
    v_quote.origin_lng,
    v_quote.destination_lat,
    v_quote.destination_lng,
    v_quote.amount,
    NULLIF(pg_catalog.left(COALESCE(p_observation, ''), 1000), ''),
    NULLIF(pg_catalog.left(COALESCE(p_payment_method, ''), 80), ''),
    COALESCE(p_departure_time, v_now),
    v_now,
    v_now
  ) RETURNING id INTO v_ride_id;

  INSERT INTO public.ride_state_audit (
    ride_id, from_state, to_state, changed_by, reason, metadata, created_at
  ) VALUES (
    v_ride_id,
    'none',
    'requested',
    v_quote.passenger_profile_id::text,
    'Delivery created',
    pg_catalog.jsonb_build_object(
      'event', 'delivery_created',
      'ride_mode', 'motoboy',
      'source_type', p_source_type,
      'source_id', p_source_id,
      'pricing_quote_id', v_quote.id,
      'pricing_rule_id', v_quote.pricing_rule_id,
      'quote_engine_version', v_quote.quote_engine_version
    ),
    v_now
  );

  SELECT COALESCE(profile.requires_pin_for_deliveries, false)
  INTO v_pin_required
  FROM public.profiles profile
  WHERE profile.id = v_quote.passenger_profile_id;

  IF v_pin_required THEN
    INSERT INTO public.operational_verifications (
      ride_id, verification_type, is_required, required_by, required_at,
      status, verification_attempts, created_at, updated_at
    ) VALUES (
      v_ride_id, 'pin', true, 'sender', v_now,
      'pending', 0, v_now, v_now
    );
  END IF;

  UPDATE public.mobility_price_quotes quote
  SET consumed_at = v_now,
      consumed_by_ride_id = v_ride_id
  WHERE quote.id = v_quote.id
    AND quote.consumed_at IS NULL
    AND quote.consumed_by_ride_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'mobility quote consumption race detected' USING ERRCODE = '40001';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'ride_id', v_ride_id,
    'status', 'requested',
    'pin_required', v_pin_required,
    'quote_id', v_quote.id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_create_delivery_atomic(
  uuid,text,uuid,text,text,text,text,text,text,text,text,text,timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_create_delivery_atomic(
  uuid,text,uuid,text,text,text,text,text,text,text,text,text,timestamptz
) TO service_role;

CREATE OR REPLACE FUNCTION public.mobility_update_driver_availability(
  p_actor_user_id uuid,
  p_profile_id uuid,
  p_action text,
  p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL,
  p_ride_mode text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_profile_active boolean;
  v_profile_suspended boolean;
  v_verified boolean;
  v_subscription_active boolean;
  v_can_do_rides boolean;
  v_can_do_delivery boolean;
  v_active_ride_id uuid;
  v_row public.driver_availability%ROWTYPE;
BEGIN
  IF p_actor_user_id IS NULL OR p_profile_id IS NULL THEN
    RAISE EXCEPTION 'Actor and driver profile are required' USING ERRCODE = '22023';
  END IF;

  IF p_action IS NULL OR p_action NOT IN (
    'go_online',
    'go_offline',
    'set_available',
    'pause_available',
    'heartbeat'
  ) THEN
    RAISE EXCEPTION 'Unsupported driver availability action: %', p_action
      USING ERRCODE = '22023';
  END IF;

  IF p_ride_mode IS NOT NULL AND p_ride_mode NOT IN ('ride', 'motoboy') THEN
    RAISE EXCEPTION 'Invalid ride mode' USING ERRCODE = '22023';
  END IF;

  SELECT
    profile.is_active,
    COALESCE(profile.is_suspended, false) OR COALESCE(profile.suspended, false),
    COALESCE(driver.is_verified, false),
    COALESCE(driver.subscription_active, false),
    COALESCE(driver.can_do_rides, false),
    COALESCE(driver.can_do_delivery, false)
  INTO
    v_profile_active,
    v_profile_suspended,
    v_verified,
    v_subscription_active,
    v_can_do_rides,
    v_can_do_delivery
  FROM public.profiles profile
  LEFT JOIN public.driver_data driver
    ON driver.profile_id = profile.id
  WHERE profile.id = p_profile_id
    AND profile.user_id = p_actor_user_id
    AND profile.profile_type = 'driver';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver profile is not owned by the authenticated user'
      USING ERRCODE = '42501';
  END IF;

  SELECT availability.active_ride_id
  INTO v_active_ride_id
  FROM public.driver_availability availability
  WHERE availability.profile_id = p_profile_id;

  IF p_action IN ('go_online', 'set_available')
     AND v_active_ride_id IS NULL
  THEN
    IF v_profile_active IS NOT TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'profile_inactive',
        'error', 'Driver profile is not active'
      );
    END IF;

    IF v_profile_suspended IS TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'driver_suspended',
        'error', 'Driver is suspended'
      );
    END IF;

    IF v_verified IS NOT TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'driver_not_verified',
        'error', 'Driver is not verified'
      );
    END IF;

    IF v_subscription_active IS NOT TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'subscription_inactive',
        'error', 'Driver subscription is inactive'
      );
    END IF;

    IF p_ride_mode = 'ride' AND v_can_do_rides IS NOT TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'ride_capability_disabled',
        'error', 'Driver is not enabled for rides'
      );
    END IF;

    IF p_ride_mode = 'motoboy' AND v_can_do_delivery IS NOT TRUE THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'delivery_capability_disabled',
        'error', 'Driver is not enabled for deliveries'
      );
    END IF;

    IF p_ride_mode IS NULL
       AND v_can_do_rides IS NOT TRUE
       AND v_can_do_delivery IS NOT TRUE
    THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'driver_capability_disabled',
        'error', 'Driver has no enabled operational mode'
      );
    END IF;
  END IF;

  IF p_action = 'go_online' THEN
    INSERT INTO public.driver_availability (
      profile_id,
      is_online,
      is_available,
      last_seen_at,
      updated_at
    )
    VALUES (
      p_profile_id,
      true,
      false,
      v_now,
      v_now
    )
    ON CONFLICT (profile_id) DO NOTHING;

    UPDATE public.driver_availability availability
    SET
      is_online = true,
      is_available = false,
      last_seen_at = v_now,
      updated_at = v_now
    WHERE availability.profile_id = p_profile_id
    RETURNING availability.* INTO v_row;

  ELSIF p_action = 'go_offline' THEN
    UPDATE public.driver_availability availability
    SET
      is_online = false,
      is_available = false,
      last_seen_at = v_now,
      updated_at = v_now
    WHERE availability.profile_id = p_profile_id
      AND availability.active_ride_id IS NULL
    RETURNING availability.* INTO v_row;

    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'active_ride',
        'error', 'Cannot go offline with active ride'
      );
    END IF;

  ELSIF p_action = 'set_available' THEN
    IF p_lat IS NULL OR p_lng IS NULL
       OR p_lat < -90 OR p_lat > 90
       OR p_lng < -180 OR p_lng > 180
    THEN
      RAISE EXCEPTION 'Valid coordinates are required to become available'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.driver_availability availability
    SET
      is_available = true,
      current_lat = p_lat,
      current_lng = p_lng,
      last_location_update = v_now,
      last_seen_at = v_now,
      updated_at = v_now
    WHERE availability.profile_id = p_profile_id
      AND availability.is_online = true
      AND availability.active_ride_id IS NULL
    RETURNING availability.* INTO v_row;

    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'not_online_or_busy',
        'error', 'Driver must be online and not busy to become available'
      );
    END IF;

  ELSIF p_action = 'pause_available' THEN
    UPDATE public.driver_availability availability
    SET
      is_available = false,
      last_seen_at = v_now,
      updated_at = v_now
    WHERE availability.profile_id = p_profile_id
      AND availability.active_ride_id IS NULL
    RETURNING availability.* INTO v_row;

    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'active_ride_or_missing',
        'error', 'Availability cannot be paused while a ride is active'
      );
    END IF;

  ELSE
    UPDATE public.driver_availability availability
    SET last_seen_at = v_now
    WHERE availability.profile_id = p_profile_id
    RETURNING availability.* INTO v_row;

    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object(
        'success', false,
        'reason', 'availability_missing',
        'error', 'Driver availability was not initialized'
      );
    END IF;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'success', true,
    'availability', pg_catalog.to_jsonb(v_row)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_update_driver_availability(
  uuid, uuid, text, double precision, double precision, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_update_driver_availability(
  uuid, uuid, text, double precision, double precision, text
) TO service_role;
