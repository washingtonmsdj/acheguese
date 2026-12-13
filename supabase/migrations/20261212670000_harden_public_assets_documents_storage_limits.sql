-- SEC onda 15: bucket-level size limits as defense in depth (storage layer).
--
-- Audit of the full migration lineage found two buckets whose
-- file_size_limit was never aligned with the rest of the system:
--
-- 1. `public-assets` is referenced by storage policies since 2026-07
--    (public listing dropped, admin-only writers in
--    20260826032624_harden_storage_policy_roles_and_update_checks), but NO
--    migration in the lineage ever created it or set a file_size_limit /
--    allowed_mime_types on it. Its server-side size limit was whatever the
--    production project happened to carry (unbounded in the lineage).
--    This migration only bounds the size: the bucket's content class is
--    not documented in the repo, so no MIME policy is invented here --
--    allowed_mime_types and public stay exactly as they are.
--
-- 2. `documents` kept the 20971520 (20 MB) limit from
--    20260418090000_configure_storage_buckets, the loosest in the system.
--    The bucket is dormant: G5 removed its browser policies
--    (20260830100944) after proving it held 0 objects, and no runtime code
--    in src/ uploads to it (verification documents use the separate
--    `verification-documents` bucket, already bounded at 5 MB). Only
--    service_role can still write, at up to 20 MB. Align it to 10485760
--    (10 MB), the same ceiling as the other private bucket
--    (safety-evidence). Its MIME list (pdf/jpeg/png) is unchanged.
--
-- Fail-closed pattern, same as the tryon / ai-images hardenings
-- (20260818220456 / 20260818223025): incompatible existing objects abort
-- the migration naming the bucket instead of being silently grandfathered,
-- and the result is verified persisted before commit.
--
-- Closing gate: after the two updates, every bucket in the known
-- inventory must carry a non-null file_size_limit, so this class
-- ("bucket without a server-side size limit") cannot reopen silently.

BEGIN;

-- 1. public-assets: existence + incompatible-object pre-check.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'public-assets') THEN
    RAISE EXCEPTION 'public-assets bucket is missing: cannot bound a bucket the lineage never created';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.objects
    WHERE bucket_id = 'public-assets'
      AND coalesce((metadata->>'size')::bigint, 0) > 10485760
  ) THEN
    RAISE EXCEPTION 'public-assets bucket contains objects larger than the proposed 10485760 byte limit';
  END IF;
END
$$;

UPDATE storage.buckets
SET file_size_limit = 10485760,
    updated_at = now()
WHERE id = 'public-assets';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'public-assets'
      AND file_size_limit = 10485760
  ) THEN
    RAISE EXCEPTION 'public-assets storage hardening did not persist the expected size limit';
  END IF;
END
$$;

-- 2. documents: tighten 20 MB -> 10 MB, keeping it private and image/pdf-only.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'documents') THEN
    RAISE EXCEPTION 'documents bucket is missing';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM storage.objects
    WHERE bucket_id = 'documents'
      AND (
        coalesce((metadata->>'size')::bigint, 0) > 10485760
        OR coalesce(metadata->>'mimetype', '') NOT IN ('application/pdf', 'image/jpeg', 'image/png')
      )
  ) THEN
    RAISE EXCEPTION 'documents bucket contains objects incompatible with the proposed 10485760 byte limit';
  END IF;
END
$$;

UPDATE storage.buckets
SET file_size_limit = 10485760,
    updated_at = now()
WHERE id = 'documents';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'documents'
      AND public IS false
      AND file_size_limit = 10485760
      AND allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
  ) THEN
    RAISE EXCEPTION 'documents storage hardening did not persist the expected private 10485760 byte limit';
  END IF;
END
$$;

-- 3. Closing gate: no known bucket may remain without a server-side limit.
DO $$
DECLARE
  v_bucket text;
BEGIN
  FOREACH v_bucket IN ARRAY ARRAY[
    'avatars',
    'business_images',
    'classified_images',
    'event_images',
    'post_images',
    'documents',
    'public-assets',
    'tryon',
    'ai-images',
    'verification-documents',
    'media-assets',
    'safety-evidence'
  ] LOOP
    IF EXISTS (
      SELECT 1
      FROM storage.buckets
      WHERE id = v_bucket
        AND file_size_limit IS NULL
    ) THEN
      RAISE EXCEPTION 'bucket % has no server-side file_size_limit after hardening', v_bucket;
    END IF;
  END LOOP;
END
$$;

COMMIT;
