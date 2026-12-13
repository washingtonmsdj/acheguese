-- Motoboy onda 13: portao de presenca nos guardas de
-- create_profile e das capabilities de nicho -- a expansao fora do
-- perimetro de mobilidade registrada nas ondas 11/12 (la, os guardas
-- NOT IN/comparacao das funcoes de mobilidade; aqui, o funil de
-- criacao de perfis e as RPCs de capability de gastronomia).
--
-- Em PL/pgSQL, `NULL NOT IN (...)` e `NULL !~ '...'` resultam NULL e
-- o IF nao dispara: o guarda de conjunto/formato sozinho nao recusa
-- ausencia. A auditoria achou tres defeitos reais:
--
--   1. private.profile_create_profile_with_extension (vigente
--      20260718170000, o funil unico de criacao -- todos os wrappers
--      publicos e os comandos G6/G35/G36/G37 delegam pra ele sem
--      validar): `p_profile_type NOT IN (...)` nao recusa tipo NULL
--      (o INSERT nascia com profile_type NULL e so morria na
--      constraint da tabela, com erro cru fora do contrato jsonb); e
--      o guarda do handle (`v_normalized_handle !~ '...'`) nao
--      recusa handle NULL, pelo mesmo motivo.
--   2. No ramo driver da mesma funcao, cinco dos oito campos
--      obrigatorios (license_category, license_expiry,
--      license_state, vehicle_type, vehicle_year) eram conferidos
--      so com `IS NULL`, enquanto os outros tres ja usavam
--      NULLIF(btrim(...), ''): string vazia/espacos atravessava o
--      guarda de presenca -- expiry '' so morria no cast ::DATE com
--      erro cru, e year '' nascia NULL pelo NULLIF do INSERT,
--      contra o 'Incomplete driver extension data' declarado.
--      (O formato/coerencia continuam com o validador da onda 2 no
--      caminho de mobilidade; aqui fecha-se a presenca no funil.)
--   3. has_niche_capability / add_niche_capability (vigentes
--      20260426000000 + hardening 20260707153515): p_capability NULL
--      fazia `v_capabilities ? NULL` resultar NULL -- o has
--      devolvia NULL numa funcao BOOLEAN em vez de false, e o add
--      nao disparava o `?` e gravava jsonb_build_array(NULL) em
--      enabled_capabilities (capability nula nascia) e no
--      historico. Capability em branco ('') tinha o mesmo caminho.
--
-- Correcao: as tres definicoes sao republicadas verbatim a partir
-- das vigentes, com o unico acrescimo dos portoes de presenca
-- (2 + 5 campos no create_profile; 1 guarda em cada capability). Nas
-- capabilities, a republicacao reproduz o estado do hardening
-- 20260707153515 (has como SECURITY INVOKER, search_path travado
-- nas duas, ACL service_role) -- CREATE OR REPLACE sem isso
-- reverteria o hardening. Autoridade, conjuntos validos, formato
-- de resposta e ACLs intactos; nenhum arquivo de cliente muda.
-- Diff mecanico provado na trava
-- profile-create-capability-presence-guards.test.ts: revertidos os
-- portoes (e o bloco do hardening), cada bloco e byte a byte igual
-- a vigente.
--
-- Auditados e limpos (sem toque, travados na mesma spec):
--   - mark_niche_needs_upgrade: p_missing_capabilities NULL faz
--     `?| NULL` nao casar nenhuma linha e a funcao devolve a
--     contagem real (0) via ROW_COUNT -- retorno honesto, sem
--     efeito inventado.
--   - create_profile: presenca de business/professional ja usa
--     NULLIF(btrim(...), '') nos dois ramos; o ramo driver ja
--     conferia plate/model/color com o mesmo desenho (so os cinco
--     campos acima estavam nus).
--   - mobility_rpc_create_driver_profile (onda 2) valida
--     formato/coerencia antes de delegar; nada muda la.

CREATE OR REPLACE FUNCTION private.profile_create_profile_with_extension(
  p_actor_user_id UUID,
  p_profile_type TEXT,
  p_handle TEXT,
  p_display_name TEXT,
  p_avatar_url TEXT DEFAULT NULL,
  p_bio TEXT DEFAULT NULL,
  p_extension_data JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile_id UUID;
  v_business_id UUID;
  v_professional_id UUID;
  v_normalized_handle CITEXT;
  v_address_id UUID;
  v_location_id UUID;
  v_professional_slug TEXT;
  v_contact_channels JSONB := '[]'::JSONB;
  v_credentials JSONB := '{}'::JSONB;
BEGIN
  IF p_actor_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users actor WHERE actor.id = p_actor_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;

  IF p_profile_type IS NULL OR p_profile_type NOT IN ('personal', 'business', 'professional', 'driver') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid profile type');
  END IF;

  IF p_profile_type IN ('business', 'professional', 'driver')
     AND p_extension_data IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Extension data required for ' || p_profile_type || ' profiles'
    );
  END IF;

  IF p_profile_type = 'business'
     AND NULLIF(btrim(p_extension_data->>'legal_name'), '') IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'legal_name is required for business profiles'
    );
  END IF;

  IF p_profile_type = 'professional' THEN
    IF NULLIF(btrim(p_extension_data->>'profession'), '') IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'profession is required for professional profiles'
      );
    END IF;
    IF NULLIF(btrim(p_extension_data->>'location_id'), '') IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'location_id is required for professional profiles'
      );
    END IF;
  END IF;

  IF p_profile_type = 'driver' THEN
    IF NULLIF(btrim(p_extension_data->>'license_number'), '') IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'license_number is required for driver profiles'
      );
    END IF;
    IF NULLIF(btrim(p_extension_data->>'license_category'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'license_expiry'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'license_state'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'vehicle_type'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'vehicle_plate'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'vehicle_model'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'vehicle_year'), '') IS NULL
       OR NULLIF(btrim(p_extension_data->>'vehicle_color'), '') IS NULL THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Incomplete driver extension data'
      );
    END IF;
  END IF;

  v_normalized_handle := lower(btrim(regexp_replace(p_handle, '^@', '')));
  v_normalized_handle := regexp_replace(v_normalized_handle, '\s+', '-', 'g');
  IF v_normalized_handle IS NULL OR v_normalized_handle !~ '^[a-z0-9][a-z0-9-]{2,99}$' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid handle format');
  END IF;

  IF p_profile_type = 'personal' AND EXISTS (
    SELECT 1
    FROM public.profiles profile
    WHERE profile.user_id = p_actor_user_id
      AND profile.profile_type = 'personal'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'User already has a personal profile'
    );
  END IF;

  IF p_profile_type = 'driver' AND EXISTS (
    SELECT 1
    FROM public.profiles profile
    WHERE profile.user_id = p_actor_user_id
      AND profile.profile_type = 'driver'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'User already has a driver profile'
    );
  END IF;

  v_address_id := NULLIF(p_extension_data->>'address_id', '')::UUID;
  v_location_id := NULLIF(p_extension_data->>'location_id', '')::UUID;

  IF p_profile_type = 'professional' THEN
    v_professional_slug := NULLIF(btrim(COALESCE(p_extension_data->>'slug', '')), '');
    IF v_professional_slug IS NULL THEN
      v_professional_slug := v_normalized_handle::TEXT;
    END IF;
    v_professional_slug := lower(
      regexp_replace(v_professional_slug, '[^a-z0-9-]+', '-', 'g')
    );
    v_professional_slug := regexp_replace(v_professional_slug, '-+', '-', 'g');
    v_professional_slug := regexp_replace(v_professional_slug, '^-|-$', '', 'g');
  END IF;

  INSERT INTO public.profiles (
    user_id,
    profile_type,
    handle,
    name,
    display_name,
    avatar_url,
    bio
  ) VALUES (
    p_actor_user_id,
    p_profile_type,
    v_normalized_handle,
    p_display_name,
    p_display_name,
    p_avatar_url,
    p_bio
  ) RETURNING id INTO v_profile_id;

  IF p_profile_type = 'business' THEN
    INSERT INTO public.business_data (
      profile_id,
      business_name,
      legal_name,
      cnpj,
      company_type,
      industry,
      status,
      address_id,
      location_id
    ) VALUES (
      v_profile_id,
      p_extension_data->>'legal_name',
      p_extension_data->>'legal_name',
      p_extension_data->>'cnpj',
      p_extension_data->>'company_type',
      p_extension_data->>'industry',
      'pending',
      v_address_id,
      v_location_id
    ) RETURNING id INTO v_business_id;

    INSERT INTO public.profile_members (profile_id, user_id, role)
    VALUES (v_profile_id, p_actor_user_id, 'owner');

    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'channelType', contact.channel_type,
          'value', contact.channel_value,
          'visibility', 'authenticated'
        )
      ),
      '[]'::JSONB
    )
    INTO v_contact_channels
    FROM (
      VALUES
        ('phone', COALESCE(p_extension_data->>'phone', p_extension_data->'metadata'->>'phone')),
        ('whatsapp', COALESCE(p_extension_data->>'whatsapp', p_extension_data->'metadata'->>'whatsapp')),
        ('email', COALESCE(p_extension_data->>'email', p_extension_data->'metadata'->>'email'))
    ) AS contact(channel_type, channel_value)
    WHERE NULLIF(btrim(contact.channel_value), '') IS NOT NULL;

    IF jsonb_array_length(v_contact_channels) > 0 THEN
      PERFORM public.contact_rpc_patch_owned_channels(
        p_actor_user_id,
        'business',
        v_business_id,
        v_contact_channels
      );
    END IF;

  ELSIF p_profile_type = 'professional' THEN
    INSERT INTO public.professional_data (
      profile_id,
      slug,
      professional_name,
      service_category,
      service_subcategory,
      description,
      certifications,
      experience_years,
      education,
      price_range,
      service_areas,
      available_hours,
      is_accepting_clients,
      address_id,
      location_id,
      metadata
    ) VALUES (
      v_profile_id,
      v_professional_slug,
      p_display_name,
      p_extension_data->'metadata'->>'category',
      p_extension_data->>'profession',
      p_bio,
      COALESCE(p_extension_data->'certifications', '[]'::JSONB),
      NULLIF(p_extension_data->>'years_experience', '')::INTEGER,
      p_extension_data->>'education',
      p_extension_data->'metadata'->>'price_range',
      COALESCE(p_extension_data->'service_area', '[]'::JSONB),
      p_extension_data->'metadata'->'available_hours',
      true,
      v_address_id,
      v_location_id,
      COALESCE(p_extension_data->'metadata', '{}'::JSONB)
        - ARRAY['phone', 'whatsapp', 'email']
    ) RETURNING id INTO v_professional_id;

    INSERT INTO public.profile_members (profile_id, user_id, role)
    VALUES (v_profile_id, p_actor_user_id, 'owner');

    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'channelType', contact.channel_type,
          'value', contact.channel_value,
          'visibility', 'authenticated'
        )
      ),
      '[]'::JSONB
    )
    INTO v_contact_channels
    FROM (
      VALUES
        ('phone', COALESCE(p_extension_data->>'phone', p_extension_data->'metadata'->>'phone')),
        ('whatsapp', COALESCE(p_extension_data->>'whatsapp', p_extension_data->'metadata'->>'whatsapp')),
        ('email', COALESCE(p_extension_data->>'email', p_extension_data->'metadata'->>'email'))
    ) AS contact(channel_type, channel_value)
    WHERE NULLIF(btrim(contact.channel_value), '') IS NOT NULL;

    IF jsonb_array_length(v_contact_channels) > 0 THEN
      PERFORM public.contact_rpc_patch_owned_channels(
        p_actor_user_id,
        'professional',
        v_professional_id,
        v_contact_channels
      );
    END IF;

    v_credentials := jsonb_strip_nulls(
      jsonb_build_object(
        'licenseNumber', NULLIF(btrim(p_extension_data->>'license_number'), ''),
        'licenseState', NULLIF(upper(btrim(p_extension_data->>'license_state')), '')
      )
    );
    IF v_credentials <> '{}'::JSONB THEN
      PERFORM public.professional_credentials_rpc_patch_owned(
        p_actor_user_id,
        v_profile_id,
        v_credentials
      );
    END IF;

  ELSIF p_profile_type = 'driver' THEN
    INSERT INTO public.driver_data (
      profile_id,
      license_number,
      license_category,
      license_expiry,
      license_state,
      vehicle,
      vehicle_type,
      vehicle_plate,
      vehicle_model,
      vehicle_year,
      vehicle_color,
      documents_verified,
      documents_verified_at,
      background_check_status,
      background_check_date,
      is_available,
      can_do_delivery,
      can_do_rides
    ) VALUES (
      v_profile_id,
      p_extension_data->>'license_number',
      p_extension_data->>'license_category',
      (p_extension_data->>'license_expiry')::DATE,
      p_extension_data->>'license_state',
      jsonb_build_object(
        'type', p_extension_data->>'vehicle_type',
        'plate', p_extension_data->>'vehicle_plate',
        'model', p_extension_data->>'vehicle_model',
        'year', NULLIF(p_extension_data->>'vehicle_year', '')::INTEGER,
        'color', p_extension_data->>'vehicle_color'
      ),
      p_extension_data->>'vehicle_type',
      p_extension_data->>'vehicle_plate',
      p_extension_data->>'vehicle_model',
      NULLIF(p_extension_data->>'vehicle_year', '')::INTEGER,
      p_extension_data->>'vehicle_color',
      COALESCE((p_extension_data->>'documents_verified')::BOOLEAN, false),
      NULLIF(p_extension_data->>'documents_verified_at', '')::TIMESTAMPTZ,
      COALESCE(p_extension_data->>'background_check_status', 'pending'),
      NULLIF(p_extension_data->>'background_check_date', '')::TIMESTAMPTZ,
      COALESCE((p_extension_data->>'is_available')::BOOLEAN, false),
      COALESCE((p_extension_data->>'can_do_delivery')::BOOLEAN, true),
      COALESCE((p_extension_data->>'can_do_rides')::BOOLEAN, true)
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'data', jsonb_build_object(
      'profile_id', v_profile_id,
      'handle', v_normalized_handle
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION private.profile_create_profile_with_extension(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.profile_create_profile_with_extension(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
) TO service_role;

CREATE OR REPLACE FUNCTION has_niche_capability(
  p_business_id UUID,
  p_capability TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_capabilities JSONB;
BEGIN
  IF p_capability IS NULL OR btrim(p_capability) = '' THEN
    RETURN false;
  END IF;

  SELECT enabled_capabilities INTO v_capabilities
  FROM gastronomy_profiles
  WHERE business_id = p_business_id;
  
  IF v_capabilities IS NULL THEN
    RETURN false;
  END IF;
  
  RETURN v_capabilities ? p_capability;
END;
$$;

-- ============================================================================
-- 5. FUNÇÃO PARA ADICIONAR CAPABILITY
-- ============================================================================

CREATE OR REPLACE FUNCTION add_niche_capability(
  p_business_id UUID,
  p_capability TEXT,
  p_upgraded_by UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_capabilities JSONB;
  v_current_version TEXT;
  v_current_mode TEXT;
BEGIN
  IF p_capability IS NULL OR btrim(p_capability) = '' THEN
    RAISE EXCEPTION 'Capability is required';
  END IF;

  -- Buscar configuração atual
  SELECT enabled_capabilities, niche_config_version, operational_mode
  INTO v_current_capabilities, v_current_version, v_current_mode
  FROM gastronomy_profiles
  WHERE business_id = p_business_id;
  
  IF v_current_capabilities IS NULL THEN
    RAISE EXCEPTION 'Perfil gastronômico não encontrado para business_id: %', p_business_id;
  END IF;
  
  -- Verificar se já tem a capability
  IF v_current_capabilities ? p_capability THEN
    RETURN false; -- Já existe
  END IF;
  
  -- Adicionar capability
  UPDATE gastronomy_profiles
  SET 
    enabled_capabilities = enabled_capabilities || jsonb_build_array(p_capability),
    missing_capabilities = missing_capabilities - p_capability,
    last_niche_upgrade_at = NOW()
  WHERE business_id = p_business_id;
  
  -- Registrar no histórico
  INSERT INTO gastronomy_niche_upgrade_history (
    business_id,
    from_version,
    to_version,
    added_capabilities,
    from_operational_mode,
    to_operational_mode,
    upgrade_type,
    upgraded_by
  ) VALUES (
    p_business_id,
    v_current_version,
    v_current_version, -- Mesma versão, apenas adicionando capability
    jsonb_build_array(p_capability),
    v_current_mode,
    v_current_mode,
    CASE WHEN p_upgraded_by IS NULL THEN 'automatic' ELSE 'manual' END,
    p_upgraded_by
  );
  
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.has_niche_capability(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_niche_capability(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.add_niche_capability(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_niche_capability(uuid, text, uuid) TO service_role;
