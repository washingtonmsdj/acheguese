-- Onda 9 comunidade: decisao do mantenedor do comments_count da issue.
--
-- Auditoria da linhagem inteira (todas as migrations + src):
--   * support_count tem mantenedor real: trigger
--     private.sync_community_issue_support_count recalcula por count(*)
--     de public.community_issue_supports (20260713133000).
--   * report_count idem: sync_community_issue_report_count sobre
--     public.community_issue_reports.
--   * comments_count NAO tem fonte possivel: nenhuma tabela de
--     comentarios referencia public.community_issues — a unica tabela
--     de comentarios da linhagem e public.comments, cuja FK e
--     post_id -> public.posts. Nenhum trigger, RPC ou codigo do app
--     escreve community_issues.comments_count: ele nasce 0 no INSERT
--     de private.create_community_issue e so muda por escrita direta.
--   * Nenhuma tela exibe o comments_count da issue: o campo so era
--     carregado pelos mappers (CommunityIssueService /
--     AdminCommunityIssuesService) para o tipo, sem consumidor.
--
-- Decisao: nao inventar mantenedor de contagem (nao ha o que contar) nem
-- tabela de comentarios de issue (feature nova = decisao de produto).
-- O contador e aposentado: o app para de seleciona-lo/mapea-lo (onda 9)
-- e o banco o congela aqui, no desenho do guard de posts de
-- 20260713090000 (INSERT zera contadores; mudanca de contador fora da
-- escrita interna e recusada):
--   * INSERT: comments_count nasce 0, qualquer que seja o escritor.
--   * UPDATE: mudar comments_count levanta excecao, exceto com a flag
--     interna acheguese.internal_social_write = 'on' na transacao —
--     caminho sancionado pra correcao de dados pos-auditoria (ex.:
--     zerar orfaos apontados por
--     tools/supabase/audit-community-issue-counters.sql).
--
-- Os triggers de sync de support/report NAO sao afetados: eles
-- atualizam community_issues sem tocar comments_count (NEW = OLD).
-- A CHECK community_issues_comments_count_non_negative (onda 6,
-- 20261212250000) segue valendo sobre o valor congelado.
--
-- Se um dia comentarios em issues virarem feature: criar a tabela na
-- linhagem, ligar trigger de contagem no padrao dos irmaos e dropar
-- este guard — nessa ordem.

CREATE OR REPLACE FUNCTION private.guard_community_issue_comments_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, private, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.comments_count := 0;
    RETURN NEW;
  END IF;

  IF NEW.comments_count IS DISTINCT FROM OLD.comments_count
     AND COALESCE(current_setting('acheguese.internal_social_write', TRUE), '') <> 'on' THEN
    RAISE EXCEPTION 'issue_comments_count_has_no_maintainer'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_community_issue_comments_count()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_community_issue_comments_count
  ON public.community_issues;
CREATE TRIGGER trg_guard_community_issue_comments_count
  BEFORE INSERT OR UPDATE ON public.community_issues
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_community_issue_comments_count();
