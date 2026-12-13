-- Motoboy onda 2: server-side mirror of driver registration validation.
-- Client (driverRegistration.ts) validates CNH/plate/category, and the
-- mobility-rpc edge sanitizer validated part of it, but the database layer
-- only checked presence: mobility_rpc_create_driver_profile accepted any
-- license_number/plate/category, and update_owned_driver_data let a
-- registered driver swap identity fields to invalid values afterwards.
-- This migration closes both database paths and adds defense-in-depth
-- CHECKs (NOT VALID: new writes are enforced, historical rows are not
-- blocked; a later VALIDATE closes the cycle after a legacy audit).

CREATE OR REPLACE FUNCTION private.mobility_driver_identity_error(
  p_license_number text,
  p_license_category text,
  p_license_expiry text,
  p_license_state text,
  p_vehicle_type text,
  p_vehicle_plate text,
  p_vehicle_year text
)
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  v_category text := upper(btrim(COALESCE(p_license_category, '')));
  v_state text := upper(btrim(COALESCE(p_license_state, '')));
  v_vehicle_type text := lower(btrim(COALESCE(p_vehicle_type, '')));
  v_plate text := replace(upper(btrim(COALESCE(p_vehicle_plate, ''))), '-', '');
  v_expiry date;
  v_year integer;
BEGIN
  IF COALESCE(p_license_number, '') !~ '^\d{11}$' THEN
    RETURN 'Número da CNH deve ter 11 dígitos';
  END IF;

  IF v_category NOT IN ('A', 'B', 'AB', 'C', 'D', 'E') THEN
    RETURN 'Categoria da CNH inválida';
  END IF;

  IF COALESCE(p_license_expiry, '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RETURN 'Validade da CNH inválida';
  END IF;

  BEGIN
    v_expiry := p_license_expiry::date;
  EXCEPTION WHEN OTHERS THEN
    RETURN 'Validade da CNH inválida';
  END;

  IF v_expiry < CURRENT_DATE THEN
    RETURN 'A CNH informada está vencida';
  END IF;

  IF v_state NOT IN (
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
    'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
    'SP', 'SE', 'TO'
  ) THEN
    RETURN 'UF da CNH inválida';
  END IF;

  IF v_vehicle_type NOT IN ('car', 'motorcycle', 'van', 'truck') THEN
    RETURN 'Tipo de veículo inválido';
  END IF;

  -- Placa antiga (ABC1234) ou Mercosul (ABC1D23), hífen opcional.
  IF v_plate !~ '^[A-Z]{3}[0-9]{4}$'
     AND v_plate !~ '^[A-Z]{3}[0-9][A-Z][0-9]{2}$' THEN
    RETURN 'Placa do veículo inválida';
  END IF;

  IF COALESCE(p_vehicle_year, '') !~ '^\d{1,4}$' THEN
    RETURN 'Ano do veículo inválido';
  END IF;

  v_year := p_vehicle_year::integer;
  IF v_year < 2000
     OR v_year > EXTRACT(YEAR FROM CURRENT_DATE)::integer + 1 THEN
    RETURN 'Ano do veículo inválido';
  END IF;

  IF (v_vehicle_type = 'motorcycle' AND v_category NOT IN ('A', 'AB'))
     OR (v_vehicle_type IN ('car', 'van') AND v_category = 'A')
     OR (v_vehicle_type = 'truck' AND v_category NOT IN ('C', 'D', 'E')) THEN
    RETURN 'A categoria da CNH não permite conduzir este veículo';
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.mobility_driver_identity_error(
  text, text, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.mobility_driver_identity_error(
  text, text, text, text, text, text, text
) TO service_role;

COMMENT ON FUNCTION private.mobility_driver_identity_error(
  text, text, text, text, text, text, text
) IS 'Returns a PT error message when driver identity data (CNH/plate/category/vehicle) is invalid, NULL when valid. Single server mirror of driverRegistration.ts validation.';

-- Creation path: validate format/coherence before delegating to the shared
-- profile creator (which keeps owning presence errors and persistence).
CREATE OR REPLACE FUNCTION public.mobility_rpc_create_driver_profile(
  p_actor_user_id uuid,
  p_handle text,
  p_display_name text,
  p_avatar_url text,
  p_bio text,
  p_extension_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, pg_temp
AS $$
DECLARE
  v_error text;
BEGIN
  IF p_extension_data IS NOT NULL
     AND jsonb_typeof(p_extension_data) = 'object'
     AND p_extension_data->>'license_number' IS NOT NULL
     AND p_extension_data->>'license_category' IS NOT NULL
     AND p_extension_data->>'license_expiry' IS NOT NULL
     AND p_extension_data->>'license_state' IS NOT NULL
     AND p_extension_data->>'vehicle_type' IS NOT NULL
     AND p_extension_data->>'vehicle_plate' IS NOT NULL
     AND p_extension_data->>'vehicle_year' IS NOT NULL
  THEN
    v_error := private.mobility_driver_identity_error(
      p_extension_data->>'license_number',
      p_extension_data->>'license_category',
      p_extension_data->>'license_expiry',
      p_extension_data->>'license_state',
      p_extension_data->>'vehicle_type',
      p_extension_data->>'vehicle_plate',
      p_extension_data->>'vehicle_year'
    );
    IF v_error IS NOT NULL THEN
      RETURN jsonb_build_object('success', false, 'error', v_error);
    END IF;
  END IF;

  RETURN private.profile_create_profile_with_extension(
    p_actor_user_id,
    'driver',
    p_handle,
    p_display_name,
    p_avatar_url,
    p_bio,
    p_extension_data
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mobility_rpc_create_driver_profile(
  uuid, text, text, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mobility_rpc_create_driver_profile(
  uuid, text, text, text, text, jsonb
) TO service_role;

COMMENT ON FUNCTION public.mobility_rpc_create_driver_profile(
  uuid, text, text, text, text, jsonb
) IS 'Service-role target for atomic Driver profile creation through mobility-rpc. Validates CNH/plate/category server-side before creating.';

-- Update path: same function as 20260909160213_harden_mobility_driver_authority_g7,
-- plus merged-state validation whenever an identity field is touched, so a
-- registered driver cannot swap to an invalid CNH/plate/category afterwards.
CREATE OR REPLACE FUNCTION public.update_owned_driver_data(
  p_profile_id uuid,
  p_updates jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
SET statement_timeout TO '5s'
AS $function$
DECLARE
  v_actor_user_id uuid := auth.uid();
  v_current public.driver_data%ROWTYPE;
  v_updated public.driver_data%ROWTYPE;
  v_key text;
  v_location public.geography;
  v_lat double precision;
  v_lng double precision;
  v_identity_changed boolean := false;
  v_identity_error text;
BEGIN
  IF v_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_updates IS NULL OR pg_catalog.jsonb_typeof(p_updates) <> 'object' THEN
    RAISE EXCEPTION 'Driver update payload must be an object'
      USING ERRCODE = '22023';
  END IF;

  FOR v_key IN SELECT pg_catalog.jsonb_object_keys(p_updates)
  LOOP
    IF v_key NOT IN (
      'is_online', 'is_available', 'last_location_update', 'current_location',
      'license_number', 'license_category', 'license_expiry', 'license_state',
      'vehicle_type', 'vehicle_plate', 'vehicle_model', 'vehicle_year', 'vehicle_color'
    ) THEN
      RAISE EXCEPTION 'Unsupported driver_data field: %', v_key
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF p_updates ? 'is_online'
     AND pg_catalog.jsonb_typeof(p_updates->'is_online') <> 'boolean'
  THEN
    RAISE EXCEPTION 'is_online must be boolean' USING ERRCODE = '22023';
  END IF;

  IF p_updates ? 'is_available'
     AND pg_catalog.jsonb_typeof(p_updates->'is_available') <> 'boolean'
  THEN
    RAISE EXCEPTION 'is_available must be boolean' USING ERRCODE = '22023';
  END IF;

  IF p_updates ? 'vehicle_year'
     AND pg_catalog.jsonb_typeof(p_updates->'vehicle_year') NOT IN ('number', 'null')
  THEN
    RAISE EXCEPTION 'vehicle_year must be numeric or null' USING ERRCODE = '22023';
  END IF;

  SELECT driver.*
  INTO v_current
  FROM public.driver_data driver
  JOIN public.profiles profile ON profile.id = driver.profile_id
  WHERE driver.profile_id = p_profile_id
    AND profile.user_id = v_actor_user_id
    AND profile.profile_type = 'driver'
  FOR UPDATE OF driver;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Driver data is not owned by the authenticated user'
      USING ERRCODE = '42501';
  END IF;

  IF p_updates ? 'license_number'
     OR p_updates ? 'license_category'
     OR p_updates ? 'license_expiry'
     OR p_updates ? 'license_state'
     OR p_updates ? 'vehicle_type'
     OR p_updates ? 'vehicle_plate'
     OR p_updates ? 'vehicle_year'
  THEN
    -- Validate the merged identity (provided value wins, otherwise the
    -- stored one), mirroring the same semantics the UPDATE below applies.
    v_identity_error := private.mobility_driver_identity_error(
      CASE WHEN p_updates ? 'license_number'
        THEN NULLIF(pg_catalog.btrim(p_updates->>'license_number'), '')
        ELSE v_current.license_number END,
      CASE WHEN p_updates ? 'license_category'
        THEN NULLIF(pg_catalog.btrim(p_updates->>'license_category'), '')
        ELSE v_current.license_category END,
      CASE WHEN p_updates ? 'license_expiry'
        THEN NULLIF(p_updates->>'license_expiry', '')
        ELSE v_current.license_expiry::text END,
      CASE WHEN p_updates ? 'license_state'
        THEN NULLIF(pg_catalog.upper(pg_catalog.btrim(p_updates->>'license_state')), '')
        ELSE v_current.license_state END,
      CASE WHEN p_updates ? 'vehicle_type'
        THEN NULLIF(pg_catalog.btrim(p_updates->>'vehicle_type'), '')
        ELSE v_current.vehicle_type END,
      CASE WHEN p_updates ? 'vehicle_plate'
        THEN NULLIF(pg_catalog.upper(pg_catalog.btrim(p_updates->>'vehicle_plate')), '')
        ELSE v_current.vehicle_plate END,
      CASE WHEN p_updates ? 'vehicle_year'
        THEN p_updates->>'vehicle_year'
        ELSE v_current.vehicle_year::text END
    );
    IF v_identity_error IS NOT NULL THEN
      RAISE EXCEPTION '%', v_identity_error USING ERRCODE = '22023';
    END IF;
  END IF;

  v_location := v_current.current_location;

  IF p_updates ? 'current_location' THEN
    IF p_updates->'current_location' IS NULL
       OR pg_catalog.jsonb_typeof(p_updates->'current_location') = 'null'
    THEN
      v_location := NULL;
    ELSIF pg_catalog.jsonb_typeof(p_updates->'current_location') = 'object'
       AND pg_catalog.jsonb_typeof(p_updates->'current_location'->'lat') = 'number'
       AND pg_catalog.jsonb_typeof(p_updates->'current_location'->'lng') = 'number'
    THEN
      v_lat := (p_updates->'current_location'->>'lat')::double precision;
      v_lng := (p_updates->'current_location'->>'lng')::double precision;
      IF v_lat < -90 OR v_lat > 90 OR v_lng < -180 OR v_lng > 180 THEN
        RAISE EXCEPTION 'Invalid current_location coordinates' USING ERRCODE = '22023';
      END IF;
      v_location := public.ST_SetSRID(public.ST_MakePoint(v_lng, v_lat), 4326)::public.geography;
    ELSE
      RAISE EXCEPTION 'current_location must be {lat,lng} or null'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_updates ? 'vehicle_year'
     AND pg_catalog.jsonb_typeof(p_updates->'vehicle_year') = 'number'
  THEN
    IF (p_updates->>'vehicle_year')::integer < 1900
       OR (p_updates->>'vehicle_year')::integer >
          EXTRACT(YEAR FROM CURRENT_DATE)::integer + 1
    THEN
      RAISE EXCEPTION 'Invalid vehicle_year' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.driver_data driver
  SET
    is_online = CASE WHEN p_updates ? 'is_online'
      THEN (p_updates->>'is_online')::boolean ELSE driver.is_online END,
    is_available = CASE WHEN p_updates ? 'is_available'
      THEN (p_updates->>'is_available')::boolean ELSE driver.is_available END,
    current_location = v_location,
    last_location_update = CASE
      WHEN p_updates ? 'last_location_update'
        THEN NULLIF(p_updates->>'last_location_update', '')::timestamptz
      WHEN p_updates ? 'current_location' THEN pg_catalog.clock_timestamp()
      ELSE driver.last_location_update
    END,
    license_number = CASE WHEN p_updates ? 'license_number'
      THEN NULLIF(pg_catalog.btrim(p_updates->>'license_number'), '') ELSE driver.license_number END,
    license_category = CASE WHEN p_updates ? 'license_category'
      THEN NULLIF(pg_catalog.btrim(p_updates->>'license_category'), '') ELSE driver.license_category END,
    license_expiry = CASE WHEN p_updates ? 'license_expiry'
      THEN NULLIF(p_updates->>'license_expiry', '')::date ELSE driver.license_expiry END,
    license_state = CASE WHEN p_updates ? 'license_state'
      THEN NULLIF(pg_catalog.upper(pg_catalog.btrim(p_updates->>'license_state')), '') ELSE driver.license_state END,
    vehicle_type = CASE WHEN p_updates ? 'vehicle_type'
      THEN NULLIF(pg_catalog.btrim(p_updates->>'vehicle_type'), '') ELSE driver.vehicle_type END,
    vehicle_plate = CASE WHEN p_updates ? 'vehicle_plate'
      THEN NULLIF(pg_catalog.upper(pg_catalog.btrim(p_updates->>'vehicle_plate')), '') ELSE driver.vehicle_plate END,
    vehicle_model = CASE WHEN p_updates ? 'vehicle_model'
      THEN NULLIF(pg_catalog.btrim(p_updates->>'vehicle_model'), '') ELSE driver.vehicle_model END,
    vehicle_year = CASE WHEN p_updates ? 'vehicle_year'
      THEN NULLIF(p_updates->>'vehicle_year', '')::integer ELSE driver.vehicle_year END,
    vehicle_color = CASE WHEN p_updates ? 'vehicle_color'
      THEN NULLIF(pg_catalog.btrim(p_updates->>'vehicle_color'), '') ELSE driver.vehicle_color END
  WHERE driver.profile_id = p_profile_id
  RETURNING driver.* INTO v_updated;

  IF p_updates ? 'vehicle_type'
     OR p_updates ? 'vehicle_plate'
     OR p_updates ? 'vehicle_model'
     OR p_updates ? 'vehicle_year'
     OR p_updates ? 'vehicle_color'
  THEN
    UPDATE public.driver_data driver
    SET vehicle = pg_catalog.jsonb_strip_nulls(
      pg_catalog.jsonb_build_object(
        'type', v_updated.vehicle_type,
        'plate', v_updated.vehicle_plate,
        'model', v_updated.vehicle_model,
        'year', v_updated.vehicle_year,
        'color', v_updated.vehicle_color
      )
    )
    WHERE driver.profile_id = p_profile_id
    RETURNING driver.* INTO v_updated;
  END IF;

  v_identity_changed :=
    v_updated.license_number IS DISTINCT FROM v_current.license_number
    OR v_updated.license_category IS DISTINCT FROM v_current.license_category
    OR v_updated.license_expiry IS DISTINCT FROM v_current.license_expiry
    OR v_updated.license_state IS DISTINCT FROM v_current.license_state
    OR v_updated.vehicle_type IS DISTINCT FROM v_current.vehicle_type
    OR v_updated.vehicle_plate IS DISTINCT FROM v_current.vehicle_plate
    OR v_updated.vehicle_model IS DISTINCT FROM v_current.vehicle_model
    OR v_updated.vehicle_year IS DISTINCT FROM v_current.vehicle_year
    OR v_updated.vehicle_color IS DISTINCT FROM v_current.vehicle_color;

  IF v_identity_changed THEN
    UPDATE public.driver_data driver
    SET
      is_verified = false,
      documents_verified = false,
      documents_verified_at = NULL,
      background_check_status = 'pending',
      background_check_date = NULL
    WHERE driver.profile_id = p_profile_id
    RETURNING driver.* INTO v_updated;
  END IF;

  RETURN pg_catalog.to_jsonb(v_updated);
END;
$function$;

-- Grant state preserved from 20261005222823 (mobility paused): service_role only.
REVOKE ALL ON FUNCTION public.update_owned_driver_data(uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_owned_driver_data(uuid, jsonb)
  TO service_role;

COMMENT ON FUNCTION public.update_owned_driver_data(uuid, jsonb) IS
  'Server-owned self-service driver mutation. Privileged driver authority is immutable to browser clients and identity changes invalidate verification. Identity fields (CNH/plate/category/vehicle) are validated against the merged state server-side.';

-- Defense in depth: format CHECKs on driver_data itself. NULL stays allowed
-- (admin bootstrap creates driver rows without identity data; presence is
-- enforced on the registration paths above). NOT VALID keeps historical
-- rows from blocking the migration; VALIDATE runs after a legacy audit.
ALTER TABLE public.driver_data
  ADD CONSTRAINT driver_data_license_number_format
    CHECK (license_number IS NULL OR license_number ~ '^\d{11}$') NOT VALID,
  ADD CONSTRAINT driver_data_license_category_valid
    CHECK (license_category IS NULL
      OR upper(license_category) IN ('A', 'B', 'AB', 'C', 'D', 'E')) NOT VALID,
  ADD CONSTRAINT driver_data_vehicle_plate_format
    CHECK (vehicle_plate IS NULL
      OR replace(upper(vehicle_plate), '-', '') ~ '^[A-Z]{3}[0-9]{4}$'
      OR replace(upper(vehicle_plate), '-', '') ~ '^[A-Z]{3}[0-9][A-Z][0-9]{2}$') NOT VALID,
  ADD CONSTRAINT driver_data_vehicle_type_valid
    CHECK (vehicle_type IS NULL
      OR vehicle_type IN ('car', 'motorcycle', 'van', 'truck')) NOT VALID,
  ADD CONSTRAINT driver_data_category_vehicle_coherence
    CHECK (vehicle_type IS NULL OR license_category IS NULL
      OR (vehicle_type = 'motorcycle' AND upper(license_category) IN ('A', 'AB'))
      OR (vehicle_type IN ('car', 'van') AND upper(license_category) <> 'A')
      OR (vehicle_type = 'truck' AND upper(license_category) IN ('C', 'D', 'E'))) NOT VALID,
  ADD CONSTRAINT driver_data_vehicle_year_range
    CHECK (vehicle_year IS NULL OR vehicle_year BETWEEN 2000 AND 2100) NOT VALID;
