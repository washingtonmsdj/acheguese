BEGIN;

-- Onda 13 (comunidade) — varredura de RPCs das Edge Functions x banco.
-- A varredura completa (117 nomes distintos chamados em
-- supabase/functions, literais + despacho dinâmico) achou 3 ausentes da
-- linhagem:
--   - mobility_get_driver_ride_history e mobility_get_driver_earnings_history
--     têm definição desenhada e testada, mas só em
--     docs/09-reference/migrations-pending (G73/G74) — promover a fila
--     pendente é ato deliberado com preflight (README da pasta; a G73
--     também altera POLICY de ride_requests), não é reconciliação desta
--     onda; a spec da onda 13 trava a dívida localizada.
--   - get_email_by_username é drift puro: existe no banco real
--     (types.generated.ts: Args { p_username: string }, Returns: string;
--     auditoria do Security Advisor de 2026-07-06 registra
--     get_email_by_username(text) executável só por service_role), é
--     chamada pelo broker auth-username-login com o cliente service_role,
--     e a migration 20260707103853_harden_username_auth_rpc_surface já
--     endurece a ACL dela — mas nenhuma migration a CRIA: um ambiente
--     reconstruído só da linhagem nasce sem a função e o login por
--     username quebra. Esta migration a reconcilia.
--
-- Contrato (só evidência do repo):
--   - Assinatura/retorno: types.generated.ts (p_username text -> text).
--   - Chamador único: supabase/functions/auth-username-login, via cliente
--     service_role, com o identificador já normalizado (trim, sem '@'
--     inicial, minúsculas); o e-mail resolvido nunca sai do servidor.
--   - Fonte dos dados: public.profiles.username é o identificador de
--     login (unicidade por lower(username) garantida pelo trigger de
--     signup 20260920094751 + índice idx_profiles_username_lower_active
--     de 20260713150000) e profiles.user_id -> auth.users.email.
--   - ACL final idêntica à da migration de hardening de 2026-07-07:
--     service_role apenas; anon/authenticated/PUBLIC revogados. Num
--     ambiente novo, a função já nasce endurecida e a migration antiga
--     vira reafirmação sem efeito.

CREATE OR REPLACE FUNCTION public.get_email_by_username(p_username TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.email::TEXT
  FROM public.profiles AS p
  JOIN auth.users AS u ON u.id = p.user_id
  WHERE p.username IS NOT NULL
    AND p.username <> ''
    AND p.user_id IS NOT NULL
    AND btrim(COALESCE(p_username, '')) <> ''
    AND lower(p.username) = lower(btrim(p_username))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.get_email_by_username(TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_email_by_username(TEXT) TO service_role;

COMMIT;
