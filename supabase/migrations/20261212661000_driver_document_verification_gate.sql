-- Motoboy onda 3: document verification gate for driver approval.
-- Ondas 1-2 validated the identity DATA (CNH/plate/category) on client,
-- edge and database. The document/verification chain itself was open:
--   1. append_driver_moderation_event approved a driver with no document
--      evidence at all: no approved 'document' row in the canonical
--      public.verification aggregate was required.
--   2. The approval had no operational effect: no code path (client, edge
--      or RPC) ever wrote driver_data.is_verified / documents_verified /
--      documents_verified_at for a regular driver, while dispatch,
--      availability and ride acceptance all gate on is_verified = true.
--      The admin panel showed "verified" (it reads the event) while the
--      approved motoboy stayed blocked everywhere.
--   3. Rejection never undid verification either (no sync in any
--      direction).
--   4. review_profile_verification approved 'document' verifications with
--      document_url NULL: "document verified" with no document attached.
-- This migration closes the chain server-side:
--   - 'document' approvals require a real document reference under the
--     canonical storage://verification-documents/<profile>/ contract.
--   - Driver 'approved' requires valid identity (onda 2 validator) AND an
--     approved document verification with a document attached; on success
--     it syncs the operational projection (is_verified/documents_verified)
--     in the same transaction. 'rejected' clears the projection.
-- Module mobility stays paused; grants are preserved exactly.

-- ---------------------------------------------------------------------------
-- 1. review_profile_verification: no document approval without a document.
--    Body copied from 20260718163000 plus the document guard.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.review_profile_verification(
  p_actor_user_id UUID,
  p_verification_id UUID,
  p_decision TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, private
AS $$
DECLARE
  v_decision TEXT := lower(trim(COALESCE(p_decision, '')));
  v_reason TEXT := NULLIF(trim(COALESCE(p_reason, '')), '');
  v_status TEXT;
  v_row public.verification%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     OR p_actor_user_id IS NULL
     OR NOT COALESCE(private.is_admin_user(p_actor_user_id), FALSE) THEN
    RAISE EXCEPTION 'profile_verification_admin_required'
      USING ERRCODE = '42501';
  END IF;

  IF v_decision NOT IN ('approve', 'reject', 'revoke') THEN
    RAISE EXCEPTION 'invalid_profile_verification_decision'
      USING ERRCODE = '22023';
  END IF;

  IF v_decision IN ('reject', 'revoke')
     AND (v_reason IS NULL OR length(v_reason) < 10) THEN
    RAISE EXCEPTION 'profile_verification_decision_reason_required'
      USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL AND length(v_reason) > 500 THEN
    RAISE EXCEPTION 'profile_verification_reason_too_long'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_row
  FROM public.verification
  WHERE id = p_verification_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_verification_not_found'
      USING ERRCODE = 'P0002';
  END IF;

  IF (v_decision IN ('approve', 'reject') AND v_row.status <> 'pending')
     OR (v_decision = 'revoke' AND v_row.status <> 'approved') THEN
    RAISE EXCEPTION 'invalid_profile_verification_transition'
      USING ERRCODE = '22023';
  END IF;

  -- Onda 3: aprovar verificacao de documento exige o documento anexado sob o
  -- contrato canonico do bucket privado do proprio perfil.
  IF v_decision = 'approve'
     AND v_row.verification_type = 'document'
     AND (v_row.document_url IS NULL
          OR v_row.document_url NOT LIKE
            'storage://verification-documents/' || v_row.profile_id::TEXT || '/%')
  THEN
    RAISE EXCEPTION 'profile_verification_document_required'
      USING ERRCODE = '22023';
  END IF;

  v_status := CASE v_decision
    WHEN 'approve' THEN 'approved'
    WHEN 'reject' THEN 'rejected'
    ELSE 'revoked'
  END;

  UPDATE public.verification
  SET status = v_status,
      review_reason = v_reason,
      reviewed_at = now(),
      reviewed_by = p_actor_user_id,
      updated_at = now()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  IF v_row.verification_type = 'document' THEN
    UPDATE public.profiles
    SET verified = v_status = 'approved',
        verified_at = CASE WHEN v_status = 'approved' THEN now() ELSE NULL END,
        updated_at = now()
    WHERE id = v_row.profile_id;
  END IF;

  INSERT INTO private.profile_verification_audit_log (
    verification_id,
    profile_id,
    verification_type,
    actor_user_id,
    action,
    reason
  ) VALUES (
    v_row.id,
    v_row.profile_id,
    v_row.verification_type,
    p_actor_user_id,
    v_status,
    v_reason
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'profile_id', v_row.profile_id,
    'verification_type', v_row.verification_type,
    'status', v_row.status,
    'reviewed_at', v_row.reviewed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.review_profile_verification(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_profile_verification(UUID, UUID, TEXT, TEXT)
  TO service_role;

-- ---------------------------------------------------------------------------
-- 2. append_driver_moderation_event: approval gated on verified documents
--    and synced to the driver_data operational projection.
--    Body copied from G28 (20260909204327) plus the gate and the sync.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.append_driver_moderation_event(
  p_driver_profile_id uuid,
  p_action text,
  p_reason text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS public.driver_moderation_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET statement_timeout TO '3s'
AS $function$
DECLARE
  v_admin_profile_id uuid;
  v_event public.driver_moderation_events%ROWTYPE;
  v_action text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_action, '')));
  v_reason text := NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '');
  v_metadata jsonb := COALESCE(p_metadata, '{}'::jsonb);
  v_driver public.driver_data%ROWTYPE;
  v_identity_error text;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(private.is_admin_from_roles(auth.uid()), false)
  THEN
    RAISE EXCEPTION 'driver_moderation_admin_required'
      USING ERRCODE = '42501';
  END IF;

  SELECT profile.id
  INTO v_admin_profile_id
  FROM public.profiles profile
  LEFT JOIN public.user_active_profiles selection
    ON selection.user_id = auth.uid()
   AND selection.profile_id = profile.id
  WHERE profile.user_id = auth.uid()
    AND profile.is_active = true
  ORDER BY
    CASE WHEN selection.profile_id IS NOT NULL THEN 0 ELSE 1 END,
    CASE WHEN profile.profile_type::text = 'personal' THEN 0 ELSE 1 END,
    profile.created_at,
    profile.id
  LIMIT 1;

  IF v_admin_profile_id IS NULL THEN
    RAISE EXCEPTION 'driver_moderation_admin_profile_required'
      USING ERRCODE = '42501';
  END IF;

  SELECT driver.*
  INTO v_driver
  FROM public.driver_data driver
  JOIN public.profiles profile
    ON profile.id = driver.profile_id
  WHERE driver.profile_id = p_driver_profile_id
    AND profile.is_active = true;

  IF p_driver_profile_id IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'driver_profile_required'
      USING ERRCODE = '22023';
  END IF;

  IF v_action NOT IN (
    'approved','rejected','suspended',
    'reactivated','set_online','set_offline'
  ) THEN
    RAISE EXCEPTION 'invalid_driver_moderation_action'
      USING ERRCODE = '22023';
  END IF;

  IF v_action IN ('rejected','suspended') AND v_reason IS NULL THEN
    RAISE EXCEPTION 'driver_moderation_reason_required'
      USING ERRCODE = '22023';
  END IF;

  IF v_reason IS NOT NULL AND pg_catalog.char_length(v_reason) > 1000 THEN
    RAISE EXCEPTION 'driver_moderation_reason_too_long'
      USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_typeof(v_metadata) <> 'object'
     OR pg_catalog.pg_column_size(v_metadata) > 16384
  THEN
    RAISE EXCEPTION 'invalid_driver_moderation_metadata'
      USING ERRCODE = '22023';
  END IF;

  -- Onda 3: aprovar motorista exige identidade valida (validador da onda 2)
  -- e documento aprovado no agregado canonico de verificacao, com o
  -- documento anexado. Sem isso, a aprovacao nao acontece.
  IF v_action = 'approved' THEN
    v_identity_error := private.mobility_driver_identity_error(
      v_driver.license_number,
      v_driver.license_category,
      v_driver.license_expiry::text,
      v_driver.license_state,
      v_driver.vehicle_type,
      v_driver.vehicle_plate,
      v_driver.vehicle_year::text
    );

    IF v_identity_error IS NOT NULL THEN
      RAISE EXCEPTION 'driver_identity_invalid'
        USING ERRCODE = '22023',
              DETAIL = v_identity_error;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.verification verification
      WHERE verification.profile_id = p_driver_profile_id
        AND verification.verification_type = 'document'
        AND verification.status = 'approved'
        AND verification.document_url IS NOT NULL
        AND verification.document_url LIKE
          'storage://verification-documents/' || p_driver_profile_id::text || '/%'
    ) THEN
      RAISE EXCEPTION 'driver_documents_not_verified'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.driver_moderation_events (
    driver_profile_id,
    admin_profile_id,
    action,
    reason,
    metadata,
    created_at
  )
  VALUES (
    p_driver_profile_id,
    v_admin_profile_id,
    v_action,
    v_reason,
    v_metadata,
    pg_catalog.clock_timestamp()
  )
  RETURNING * INTO v_event;

  -- Onda 3: a decisao sincroniza a projecao operacional na mesma transacao.
  -- Dispatch, disponibilidade e aceite de corrida leem driver_data, nao o
  -- evento: aprovacao sem sync deixava o motoboy aprovado bloqueado, e
  -- rejeicao posterior nao desfazia verificacao anterior.
  IF v_action = 'approved' THEN
    UPDATE public.driver_data driver
    SET is_verified = true,
        documents_verified = true,
        documents_verified_at = pg_catalog.clock_timestamp()
    WHERE driver.profile_id = p_driver_profile_id;
  ELSIF v_action = 'rejected' THEN
    UPDATE public.driver_data driver
    SET is_verified = false,
        documents_verified = false,
        documents_verified_at = NULL
    WHERE driver.profile_id = p_driver_profile_id;
  END IF;

  RETURN v_event;
END;
$function$;

REVOKE ALL ON FUNCTION public.append_driver_moderation_event(
  uuid, text, text, jsonb
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_driver_moderation_event(
  uuid, text, text, jsonb
) TO authenticated, service_role;

COMMENT ON FUNCTION public.append_driver_moderation_event(
  uuid, text, text, jsonb
) IS
  'Admin-only append command for immutable driver moderation history. Approval requires valid driver identity and an approved document verification with the document attached, and syncs driver_data.is_verified/documents_verified in the same transaction; rejection clears them. Actor profile and timestamp are derived server-side.';
