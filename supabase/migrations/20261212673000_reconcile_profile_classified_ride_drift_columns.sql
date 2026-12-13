-- Onda 14 (comunidade): reconcilia colunas drift de profiles, classifieds
-- e ride_requests.
--
-- Estas colunas existem no banco real (provado por
-- src/integrations/supabase/types.generated.ts) e são usadas por funções
-- da própria linhagem e pelas Edge Functions, mas nenhuma migration as
-- cria: um ambiente reconstruído só da linhagem nasce sem elas e as
-- funções quebram. ADD COLUMN IF NOT EXISTS é no-op no banco real.
--
-- Evidência por coluna:
-- - profiles.suspended / suspended_until / suspension_reason:
--   types.generated (boolean / string / string); o broker
--   20260910001344 (G36) declara p_suspended boolean e
--   p_suspended_until timestamptz e grava os três em profiles;
--   20260713100000 grava suspended_until/suspension_reason em profiles;
--   _shared/mobilityCreationAuthorization e admin-get-user leem os três.
-- - classifieds.seller_id: types.generated; 20260714118000 lê
--   classifieds.seller_id como profile do dono; user-delete-account
--   filtra por ela.
-- - ride_requests.pickup_address_id: types.generated; a linhagem faz
--   JOIN addresses.id = ride_requests.pickup_address_id
--   (20260717141000, 20260819122126, 20260909125837);
--   auto-dispatch-ride seleciona a coluna.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_until timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

ALTER TABLE public.classifieds
  ADD COLUMN IF NOT EXISTS seller_id uuid;

ALTER TABLE public.ride_requests
  ADD COLUMN IF NOT EXISTS pickup_address_id uuid;
