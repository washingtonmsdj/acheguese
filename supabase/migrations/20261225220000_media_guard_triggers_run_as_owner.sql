-- Galeria de fotos: o dono da empresa nao consegue adicionar foto.
--
-- Defeito medido em producao em 25/12/2026, com conta comum dona da empresa:
--   INSERT em public.business_gallery -> 42501
--   "permission denied for function require_attachable_owned_media_asset"
--
-- Causa: os gatilhos guard_* foram criados como SECURITY INVOKER, mas chamam
-- private.require_attachable_owned_media_asset, cujo EXECUTE foi revogado de
-- authenticated na mesma migracao (20260715113000). Onde a escrita passa por
-- RPC definer (logo e capa da empresa) funciona; onde o navegador grava direto
-- na tabela, com RLS, falha sempre: galeria e fotos de classificados.
--
-- Correcao: esses dois gatilhos passam a rodar como o dono da funcao, igual aos
-- pares sync_* da mesma tabela. O que NAO muda:
--   * a RLS continua decidindo quem grava: WITH CHECK e avaliado com o papel de
--     quem chamou, depois do gatilho BEFORE;
--   * a imagem continua tendo de pertencer ao perfil dono, estar ativa, ser do
--     preset certo e nao estar presa a outro item;
--   * authenticated continua sem EXECUTE nas funcoes private de midia;
--   * search_path segue fixo na definicao das funcoes.
--
-- Os mesmos comandos ja foram executados a mao em producao em 25/12/2026, com
-- autorizacao do dono (upload de duas fotos conferido em seguida). Reaplicar
-- por esta migracao nao muda nada: ela e idempotente.
--
-- Reversao: ALTER FUNCTION ... SECURITY INVOKER nas duas funcoes.

BEGIN;

ALTER FUNCTION private.guard_business_gallery_media_asset() SECURITY DEFINER;
ALTER FUNCTION private.guard_classified_media_assets() SECURITY DEFINER;

REVOKE ALL ON FUNCTION private.guard_business_gallery_media_asset()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_classified_media_assets()
  FROM PUBLIC, anon, authenticated;

COMMIT;
