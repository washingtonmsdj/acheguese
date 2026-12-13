-- Onda 6 comunidade: contadores de issue civica nao-negativos no banco.
--
-- Contexto: support_count/report_count de public.community_issues sao
-- recalculados por triggers (sync_community_issue_support_count /
-- sync_community_issue_report_count, migration 20260713133000) a partir de
-- count(*) das tabelas-fonte -- nunca negativos por esse caminho. Mas
-- nenhuma CHECK impedia escrita direta (API/admin/importacao) de gravar
-- contador negativo, e comments_count nem mantenedor tem na linhagem
-- (nenhum trigger/RPC o atualiza; nasce no INSERT do create e pode ser
-- alterado direto). O app ja saneia na leitura (postCounts), mas a
-- garantia primaria e do banco.
--
-- Padrao das ondas de dinheiro/eventos: CHECK NOT VALID protege a
-- escrita nova sem travar o deploy por historico sujo; a auditoria
-- somente-leitura (tools/supabase/audit-community-issue-counters.sql)
-- aponta o legado antes do VALIDATE.

ALTER TABLE public.community_issues
  ADD CONSTRAINT community_issues_support_count_non_negative
  CHECK (support_count IS NULL OR support_count >= 0) NOT VALID;

ALTER TABLE public.community_issues
  ADD CONSTRAINT community_issues_comments_count_non_negative
  CHECK (comments_count IS NULL OR comments_count >= 0) NOT VALID;

ALTER TABLE public.community_issues
  ADD CONSTRAINT community_issues_report_count_non_negative
  CHECK (report_count IS NULL OR report_count >= 0) NOT VALID;
