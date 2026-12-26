-- CHECKs de dinheiro das entregas legadas (delivery_requests) e
-- do preco inicial dos programas de educacao (onda 30 da lane
-- de pagamentos).
--
-- Causa raiz: a varredura da onda 29 cobriu as colunas de
-- dinheiro numeric/decimal achadas por nome na linhagem, mas
-- tres colunas reais ficaram de fora da lista -- provado nesta
-- onda por varredura completa das definicoes de coluna
-- numeric/decimal da linhagem inteira, separando coluna real de
-- parametro de funcao (p_*), variavel (v_*) e saida de funcao
-- (RETURNS TABLE, ex.: min/max_delivery_fee de
-- get_delivery_areas_summary e classified_price do read model
-- de classificados -- derivados de colunas ja protegidas, nao
-- colunas):
--
--   public.delivery_requests   delivery_fee DECIMAL(10,2)
--                              NOT NULL DEFAULT 0 e
--                              driver_payment DECIMAL(10,2)
--                              nullable (20260413160000). A
--                              tabela nasceu SEM nenhuma CHECK
--                              de dinheiro (as unicas CHECK do
--                              arquivo de nascimento sao WITH
--                              CHECK de RLS): negativo e NaN
--                              sempre passaram na escrita
--                              direta no banco. Nenhum servico
--                              de src/ le estas colunas hoje
--                              (sistema de entregas legado,
--                              anterior ao broker de mobilidade)
--                              -- o buraco e a persistencia.
--   public.education_programs  price_from DECIMAL(10,2)
--                              nullable (20260426130001), o
--                              "a partir de R$" publico do
--                              programa. Na linhagem base nao ha
--                              CHECK de dinheiro; a lane de
--                              educacao adiciona a CHECK dela de
--                              nao-negatividade (>= 0, sufixo
--                              _non_negative) na migration
--                              20261212220000, mas comparacao nao
--                              barra NaN: no Postgres o NaN de
--                              numeric e MAIOR que qualquer
--                              numero, entao `NaN >= 0` e
--                              verdadeiro e a CHECK aceita. Esta
--                              onda fecha o NaN com nome proprio,
--                              sem tocar na constraint da outra
--                              lane.
--
-- Nas tres colunas a CHECK nova combina os dois lados:
-- `>= 0 AND <> 'NaN'::numeric` (o >= 0 sozinho nao basta,
-- porque NaN >= 0 e verdadeiro). Nas nullable, NULL segue
-- valido (ausencia de preco/pagamento, nunca valor inventado).
--
-- delivery_requests foi aposentada pela propria linhagem
-- (20260830033337 remove o cluster legado de entregas) e nao existe
-- em producao: onde ela nao existe mais, o bloco dela e pulado com
-- aviso. education_programs segue sem guarda.
-- Fora de proposito, com motivo provado na varredura: colunas
-- double precision da linhagem sao so geografia (lat/lng/
-- distancia); saldos inteiros de pontos/moedas nao existem na
-- linhagem; billing_webhooks.amount_cents e INTEGER (sem NaN)
-- e registra o valor que o provedor declarou no webhook --
-- recusar negativo ali quebraria a ingestao de eventos
-- legitimos (ex.: estorno), decisao de produto fora desta
-- serie.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy
-- se houver linha historica suja; o saneamento do legado segue
-- o ciclo das ondas 8/21/23-29 -- auditoria somente-leitura
-- (tools/supabase/audit-delivery-requests-education-money-constraints.sql),
-- correcao das linhas apontadas e VALIDATE CONSTRAINT na
-- migration 20261212450000, que falha fechado se o historico
-- ainda estiver sujo. Nenhuma correcao de saneamento roda
-- aqui: valor historico e decisao de dados do admin.

DO $migration$
BEGIN
  IF to_regclass('public.delivery_requests') IS NULL THEN
    RAISE NOTICE
      'public.delivery_requests ausente neste banco: CHECKs de dinheiro da onda 30 nao se aplicam a ela';
    RETURN;
  END IF;

  ALTER TABLE public.delivery_requests
    ADD CONSTRAINT delivery_requests_delivery_fee_money_valid
      CHECK (delivery_fee >= 0
             AND delivery_fee <> 'NaN'::numeric) NOT VALID,
    ADD CONSTRAINT delivery_requests_driver_payment_money_valid
      CHECK (driver_payment IS NULL
             OR (driver_payment >= 0
                 AND driver_payment <> 'NaN'::numeric)) NOT VALID;
END;
$migration$;

ALTER TABLE public.education_programs
  ADD CONSTRAINT education_programs_price_from_money_valid
    CHECK (price_from IS NULL
           OR (price_from >= 0
               AND price_from <> 'NaN'::numeric)) NOT VALID;
