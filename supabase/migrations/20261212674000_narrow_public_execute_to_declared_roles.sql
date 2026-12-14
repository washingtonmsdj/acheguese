-- Onda 27 (segurança): fecha o resíduo PUBLIC além do desenho declarado.
--
-- A classificação das 123 funções public ainda executáveis por papéis de
-- navegador após a onda 26 provou desenho (chamador real no cliente/Edge
-- e/ou contrato explícito de criação) em 121. Sobraram 2 em que o papel
-- PUBLIC — que concede EXECUTE a QUALQUER papel, presente ou futuro —
-- excede o desenho declarado na própria linhagem:
--
-- 1) get_profile_by_slug(text): a migration de criação
--    (20260418010000) declara GRANT EXECUTE TO anon, authenticated
--    ("para URLs públicas"). O PUBLIC é o default da era 1 que nunca foi
--    revogado. Revoga só o PUBLIC; anon/authenticated seguem como
--    declarados.
--
-- 2) rpc_get_location_descendants_ids(uuid): a migration G5
--    (20260831030016) tem postcondition que afirma EXECUTE para anon,
--    authenticated e service_role — e só esses. O PUBLIC é o default da
--    era 2. Revoga o PUBLIC e declara anon/authenticated de forma
--    explícita, preservando exatamente o acesso afirmado pela
--    postcondition (service_role já o tem e não é tocado).
--
-- Só REVOKE/GRANT de EXECUTE; nenhum corpo é redefinido.

REVOKE EXECUTE ON FUNCTION public.get_profile_by_slug(text) FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION public.rpc_get_location_descendants_ids(uuid) FROM PUBLIC;
-- security-authority: public-rpc public.rpc_get_location_descendants_ids
-- Justificativa: leitura pública de descendentes de território declarada na postcondition da G5 (anon/authenticated/service_role).
GRANT EXECUTE ON FUNCTION public.rpc_get_location_descendants_ids(uuid) TO anon, authenticated;
