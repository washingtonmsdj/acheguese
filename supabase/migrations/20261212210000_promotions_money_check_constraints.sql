-- CHECKs de dinheiro da tabela promotions (onda 23 da lane de
-- pagamentos).
--
-- Causa raiz: a tabela public.promotions NAO nasceu da linhagem de
-- migrations deste repo -- varredura nas 737 migrations (base
-- 465e1d6 + ondas 1-22) nao encontra nenhuma criacao, alteracao,
-- policy ou indice sobre ela; a unica tabela de promocoes criada
-- pela linhagem e a irma public.menu_promotions (dominio de
-- gastronomia, migration 20260418040000, ja com CHECK >= 0). Quem
-- usa promotions e so o app: AdminPromotionsService (CRUD, stats e
-- validateCode) e o resumo do AdminGastronomyService, e o contrato
-- de colunas so existe no tipo PromotionRow do servico. A tabela
-- foi criada manualmente no painel do Supabase de producao (drift
-- fora da linhagem) ou nem existe em algum ambiente -- e o banco
-- nao garantia nada sobre o dinheiro dela: a onda 22 fechou a
-- leitura/escrita no app (parseFareMoney fail-closed), mas escrita
-- direta na API gravava desconto negativo, percentual acima de
-- 100%, compra minima/desconto maximo negativos e uso acima do
-- limite.
--
-- Esta migration NAO cria a tabela: inventar a criacao dela aqui
-- poderia divergir da tabela real de producao (colunas, tipos e
-- defaults desconhecidos fora do PromotionRow).
--
-- Ausencia medida em producao em 26/12/2026: public.promotions nao
-- existe la, e a falha proposital desta migration travava todas as
-- seguintes da fila. Sem tabela nao ha dinheiro a proteger: a
-- migration avisa (NOTICE) e segue. Quem um dia criar a tabela cria
-- junto estas CHECKs (e as anti-NaN de 20261212360000).
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica divergente; o saneamento do legado segue o
-- ciclo das ondas 8/21 -- auditoria somente-leitura
-- (tools/supabase/audit-promotions-money-constraints.sql), correcao
-- das linhas apontadas e VALIDATE CONSTRAINT na migration
-- 20261212220000, que falha fechado se o historico ainda estiver
-- sujo. Nenhuma correcao de saneamento roda aqui: desconto e limite
-- de promocao historica sao decisao de dados do admin.

DO $migration$
BEGIN
  IF to_regclass('public.promotions') IS NULL THEN
    RAISE NOTICE
      'public.promotions ausente neste banco: CHECKs de dinheiro da onda 23 nao se aplicam';
    RETURN;
  END IF;

  ALTER TABLE public.promotions
    ADD CONSTRAINT promotions_discount_value_non_negative
      CHECK (discount_value IS NULL OR discount_value >= 0) NOT VALID,
    ADD CONSTRAINT promotions_percentage_discount_within_100
      CHECK (type <> 'percentage' OR discount_value IS NULL OR discount_value <= 100) NOT VALID,
    ADD CONSTRAINT promotions_min_purchase_non_negative
      CHECK (min_purchase IS NULL OR min_purchase >= 0) NOT VALID,
    ADD CONSTRAINT promotions_max_discount_non_negative
      CHECK (max_discount IS NULL OR max_discount >= 0) NOT VALID,
    ADD CONSTRAINT promotions_usage_count_within_limit
      CHECK (usage_limit IS NULL OR usage_count IS NULL OR usage_count <= usage_limit) NOT VALID;
END;
$migration$;
