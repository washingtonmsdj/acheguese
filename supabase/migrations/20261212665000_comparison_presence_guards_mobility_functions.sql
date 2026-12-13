-- Motoboy onda 12: portao de presenca (IS NULL) nos guardas de
-- comparacao (<, >, BETWEEN) das funcoes de mobilidade -- a auditoria
-- que a onda 11 registrou como proximo candidato (a onda 11 fechou os
-- guardas de conjunto NOT IN; esta fecha os de faixa).
--
-- Em PL/pgSQL, `NULL < 1`, `NULL > 1440` e `NULL NOT BETWEEN ...`
-- resultam NULL e o IF nao dispara: o guarda de faixa sozinho nao
-- recusa ausencia. A auditoria das funcoes do perimetro de
-- mobilidade/motorista achou tres guardas com defeito real:
--
--   1. public.mobility_reconcile_stale_driver_availability
--      (vigente G8): p_threshold_minutes NULL atravessava o guarda
--      (`< 1 OR > 1440`) e virava cutoff NULL -- nenhuma linha era
--      marcada nem contada e a funcao devolvia sucesso com zeros e
--      cutoff null: a reconciliacao "passava" sem reconciliar.
--   2. public.mobility_find_available_drivers_for_ride (vigente
--      onda 7): p_limit NULL atravessava o `NOT BETWEEN 1 AND 100`
--      e virava `LIMIT p_limit` = LIMIT NULL -- o quadro de
--      motoristas disponiveis respondia sem limite de linhas. O
--      mesmo defeito que a onda 11 fechou no p_limit do
--      mobility_list_driver_offers; o p_radius_km da mesma funcao
--      ja tinha o portao (`IS NULL OR <= 0 OR > 100`).
--   3. public.mobility_issue_price_quote (vigente
--      20260916101202): os quatro termos de coordenada do guarda de
--      abertura (`NOT BETWEEN` de origin/destination, lat/lng) nao
--      tinham portao de presenca -- na mesma condicao, distancia e
--      duracao tem `IS NULL OR` e as coordenadas nao. Coordenada
--      NULL atravessava a validacao declarada ('invalid mobility
--      quote request') e so morria no NOT NULL da coluna da quote,
--      com o erro cru do banco em vez do 22023 da funcao.
--
-- Correcao: as tres definicoes sao republicadas verbatim a partir
-- das vigentes, com o unico acrescimo de `IS NULL OR` nos guardas
-- (1 + 1 + 4 = 6 portoes). Autoridade, faixas validas, formato de
-- resposta e ACLs intactos; nenhum arquivo de cliente muda. Diff
-- mecanico provado na trava
-- mobility-comparison-presence-guards.test.ts: revertidos os 6
-- portoes, cada bloco e byte a byte igual a vigente.
--
-- Auditados e limpos (sem toque, travados na mesma spec):
--   - mobility_update_driver_location (G9): coordenadas com
--     `IS NULL OR ... OR NOT (p_lat BETWEEN ...)` e opcionais com
--     `IS NOT NULL AND NOT (BETWEEN)` -- o desenho correto.
--   - mobility_list_driver_offers (onda 11): p_min_price/
--     p_max_price com `IS NOT NULL AND < 0` e a comparacao entre
--     eles com os dois lados presentes; p_limit fechado na onda 11.
--   - mobility_offer_driver_atomic (onda 8): p_attempt_number com
--     `IS NULL OR < 1`. mobility_create_ride_atomic:
--     p_available_seats com `IS NULL OR < 1 OR > 8`.
--   - mobility_update_driver_availability (onda 11): coordenadas
--     do set_available com `IS NULL OR < ...`.
--   - mobility_issue_price_quote: o guarda de TTL
--     (`v_quote_ttl_seconds < 30 OR > 1800`) le variavel provada
--     presente a montante -- o texto so-digitos e conferido e o
--     cast so acontece depois desse portao.
--   - private.mobility_driver_identity_error (onda 2): v_expiry e
--     v_year so sao comparados depois dos portoes de formato
--     (regex sobre COALESCE + cast com EXCEPTION) -- presenca
--     provada a montante.
--   - update_owned_driver_data (onda 2): v_lat/v_lng so sao
--     comparados no ramo que exige jsonb_typeof = 'number' dos
--     dois; o vehicle_year idem (ramo 'number').
--   - append_driver_moderation_event (onda 3): v_metadata nasce
--     de COALESCE(p_metadata, '{}') e o comprimento de v_reason
--     e `IS NOT NULL AND > 1000`.
--   - get_driver_dispatch_summaries (onda 7):
--     COALESCE(array_length(...), 0) > 100.
--   - base g70 (onda 10): comprimentos com COALESCE(..., 0) e
--     attempt_number/contagem de tentativas com presenca da chave
--     + tipo 'number' antes do cast e da comparacao.
--   - require/claim de quote (20260916101202/20260916102110):
--     comparacoes IS DISTINCT FROM (NULL-safe) e filtros de
--     SELECT com NOT FOUND recusando -- fora da classe.

CREATE OR REPLACE FUNCTION public.mobility_reconcile_stale_driver_availability(
  p_threshold_minutes integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
SET statement_timeout TO '10s'
AS $function$
DECLARE
  v_cutoff timestamptz;
  v_marked_offline integer := 0;
  v_stale_busy integer := 0;
BEGIN
  IF p_threshold_minutes IS NULL OR p_threshold_minutes < 1 OR p_threshold_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid stale threshold' USING ERRCODE = '22023';
  END IF;

  v_cutoff := pg_catalog.clock_timestamp()
    - pg_catalog.make_interval(mins => p_threshold_minutes);

  SELECT pg_catalog.count(*)::integer
  INTO v_stale_busy
  FROM public.driver_availability availability
  WHERE availability.is_online = true
    AND availability.active_ride_id IS NOT NULL
    AND availability.last_seen_at IS NOT NULL
    AND availability.last_seen_at < v_cutoff;

  UPDATE public.driver_availability availability
  SET
    is_online = false,
    is_available = false,
    updated_at = pg_catalog.clock_timestamp()
  WHERE availability.is_online = true
    AND availability.is_available = true
    AND availability.active_ride_id IS NULL
    AND availability.last_seen_at IS NOT NULL
    AND availability.last_seen_at < v_cutoff;

  GET DIAGNOSTICS v_marked_offline = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'markedOffline', v_marked_offline,
    'staleBusy', v_stale_busy,
    'cutoff', v_cutoff
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_reconcile_stale_driver_availability(integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_reconcile_stale_driver_availability(integer)
  TO service_role;

COMMENT ON FUNCTION public.mobility_reconcile_stale_driver_availability(integer) IS
  'Service-only stale availability reconciliation. Busy drivers are counted but never auto-released.';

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

  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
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

CREATE OR REPLACE FUNCTION public.mobility_issue_price_quote(
  p_passenger_profile_id uuid,
  p_mode text,
  p_pickup_address_id uuid,
  p_dropoff_address_id uuid,
  p_pickup_location_id uuid,
  p_dropoff_location_id uuid,
  p_origin_lat double precision,
  p_origin_lng double precision,
  p_destination_lat double precision,
  p_destination_lng double precision,
  p_distance_meters integer,
  p_duration_seconds integer,
  p_routing_provider text,
  p_routing_profile text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_rule public.pricing_rules%ROWTYPE;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_quote_ttl_seconds integer;
  v_quote_ttl_text text;
  v_expected_routing_profile text;
  v_amount numeric;
  v_quote public.mobility_price_quotes%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND session_user <> 'postgres' THEN
    RAISE EXCEPTION 'service_role or postgres session is required' USING ERRCODE = '42501';
  END IF;

  IF p_passenger_profile_id IS NULL
     OR p_pickup_address_id IS NULL
     OR p_dropoff_address_id IS NULL
     OR p_pickup_location_id IS NULL
     OR p_dropoff_location_id IS NULL
     OR p_mode NOT IN ('ride', 'motoboy')
     OR p_origin_lat IS NULL OR p_origin_lat NOT BETWEEN -90 AND 90
     OR p_destination_lat IS NULL OR p_destination_lat NOT BETWEEN -90 AND 90
     OR p_origin_lng IS NULL OR p_origin_lng NOT BETWEEN -180 AND 180
     OR p_destination_lng IS NULL OR p_destination_lng NOT BETWEEN -180 AND 180
     OR p_distance_meters IS NULL OR p_distance_meters <= 0 OR p_distance_meters > 2000000
     OR p_duration_seconds IS NULL OR p_duration_seconds <= 0 OR p_duration_seconds > 172800
     OR NULLIF(pg_catalog.btrim(COALESCE(p_routing_provider, '')), '') IS NULL
     OR NULLIF(pg_catalog.btrim(COALESCE(p_routing_profile, '')), '') IS NULL THEN
    RAISE EXCEPTION 'invalid mobility quote request' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles profile WHERE profile.id = p_passenger_profile_id
  ) THEN
    RAISE EXCEPTION 'passenger profile not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT rule.*
  INTO v_rule
  FROM public.pricing_rules rule
  WHERE rule.mode = p_mode
    AND rule.is_active = true
    AND COALESCE(rule.metadata ->> 'commercial_status', '') = 'approved'
    AND (rule.valid_from IS NULL OR rule.valid_from <= v_now)
    AND (rule.valid_until IS NULL OR rule.valid_until >= v_now)
  ORDER BY rule.updated_at DESC, rule.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'commercial pricing is not approved for mode %', p_mode
      USING ERRCODE = '55000';
  END IF;

  v_quote_ttl_text := v_rule.metadata ->> 'quote_ttl_seconds';
  IF v_quote_ttl_text IS NULL OR v_quote_ttl_text !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'approved pricing rule is missing quote_ttl_seconds'
      USING ERRCODE = '55000';
  END IF;
  v_quote_ttl_seconds := v_quote_ttl_text::integer;
  IF v_quote_ttl_seconds < 30 OR v_quote_ttl_seconds > 1800 THEN
    RAISE EXCEPTION 'approved pricing rule has invalid quote_ttl_seconds'
      USING ERRCODE = '55000';
  END IF;

  v_expected_routing_profile := NULLIF(pg_catalog.btrim(COALESCE(v_rule.metadata ->> 'routing_profile', '')), '');
  IF v_expected_routing_profile IS NULL OR v_expected_routing_profile IS DISTINCT FROM p_routing_profile THEN
    RAISE EXCEPTION 'approved pricing rule routing profile is unavailable or mismatched'
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.pricing_peak_hour_multipliers peak
    WHERE peak.rule_id = v_rule.id AND peak.is_active = true
  ) OR EXISTS (
    SELECT 1
    FROM public.pricing_additional_fees fee
    WHERE fee.rule_id = v_rule.id AND fee.is_active = true
  ) THEN
    RAISE EXCEPTION 'approved pricing rule uses components unsupported by quote engine v1'
      USING ERRCODE = '55000';
  END IF;

  v_amount :=
    v_rule.base_fare
    + (p_distance_meters::numeric / 1000.0) * v_rule.price_per_km
    + (p_duration_seconds::numeric / 60.0) * v_rule.price_per_minute;

  v_amount := GREATEST(v_amount, v_rule.minimum_fare);
  IF v_rule.maximum_fare IS NOT NULL THEN
    v_amount := LEAST(v_amount, v_rule.maximum_fare);
  END IF;
  v_amount := pg_catalog.round(v_amount, 2);

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'approved pricing rule produced invalid quote amount'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.mobility_price_quotes (
    passenger_profile_id,
    mode,
    pricing_rule_id,
    pricing_rule_updated_at,
    pickup_address_id,
    dropoff_address_id,
    pickup_location_id,
    dropoff_location_id,
    origin_lat,
    origin_lng,
    destination_lat,
    destination_lng,
    distance_meters,
    duration_seconds,
    amount,
    currency,
    routing_provider,
    routing_profile,
    quote_engine_version,
    issued_at,
    expires_at,
    metadata
  ) VALUES (
    p_passenger_profile_id,
    p_mode,
    v_rule.id,
    v_rule.updated_at,
    p_pickup_address_id,
    p_dropoff_address_id,
    p_pickup_location_id,
    p_dropoff_location_id,
    p_origin_lat,
    p_origin_lng,
    p_destination_lat,
    p_destination_lng,
    p_distance_meters,
    p_duration_seconds,
    v_amount,
    'BRL',
    pg_catalog.left(pg_catalog.btrim(p_routing_provider), 64),
    pg_catalog.left(pg_catalog.btrim(p_routing_profile), 32),
    'v1_core_only',
    v_now,
    v_now + pg_catalog.make_interval(secs => v_quote_ttl_seconds),
    pg_catalog.jsonb_build_object('pricing_rule_name', v_rule.name)
  )
  RETURNING * INTO v_quote;

  RETURN pg_catalog.jsonb_build_object(
    'quote_id', v_quote.id,
    'mode', v_quote.mode,
    'amount', v_quote.amount,
    'currency', v_quote.currency,
    'distance_meters', v_quote.distance_meters,
    'duration_seconds', v_quote.duration_seconds,
    'expires_at', v_quote.expires_at,
    'pricing_rule_id', v_quote.pricing_rule_id,
    'quote_engine_version', v_quote.quote_engine_version
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.mobility_issue_price_quote(
  uuid,text,uuid,uuid,uuid,uuid,double precision,double precision,double precision,double precision,integer,integer,text,text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_issue_price_quote(
  uuid,text,uuid,uuid,uuid,uuid,double precision,double precision,double precision,double precision,integer,integer,text,text
) TO service_role;
