-- CHECKs anti-NaN de dinheiro de mobilidade (onda 27 da lane de
-- pagamentos).
--
-- Causa raiz: as CHECKs de dinheiro das tabelas de preco de
-- corrida sao comparacoes que o NaN atravessa. No Postgres, o NaN
-- de numeric e MAIOR que qualquer numero, entao `NaN >= 0` e
-- `NaN > 0` sao verdadeiros, e `maximum_fare >= minimum_fare`
-- tambem e verdadeiro quando os dois sao NaN (NaN = NaN no
-- numeric). As ondas 25 e 26 fecharam esse buraco no cardapio,
-- em delivery e na pizzaria; esta migration fecha nas 10 colunas
-- de dinheiro restantes da mesma classe, agora em mobilidade:
--
--   public.pricing_rules          base_fare, price_per_km,
--                                 price_per_minute, minimum_fare
--                                 (NOT NULL, >= 0, 20260523124500)
--                                 maximum_fare (nullable,
--                                 >= minimum_fare, 20260523124500)
--   public.pricing_additional_fees amount
--                                 (>= 0, 20260523124500)
--   public.mobility_price_quotes  amount
--                                 (> 0, 20260916101202)
--   public.ride_requests          suggested_price, final_price
--                                 (nullable, >= 0, 20260418070000)
--   public.driver_routes          price_per_seat
--                                 (NOT NULL, >= 0, 20260418070000)
--
-- Fora de proposito, com motivo: o multiplier de
-- pricing_peak_hour_multipliers NAO entra. A CHECK dele tem teto
-- (`multiplier >= 1.0 AND multiplier <= 5.0`) e, como o NaN e
-- maior que qualquer numero, `NaN <= 5.0` e FALSO -- a CHECK
-- existente ja recusa NaN no multiplier. Anti-NaN ali seria
-- redundante.
--
-- O app ja e fail-closed nesses valores (SSOT parseFareMoney e
-- derivados nas ondas 11-19, normalizeRidePrice nas ondas de
-- mobilidade 19-24); esta migration fecha o banco contra escrita
-- direta (RPC, edge, importacao) que grave NaN. >2 casas nao
-- chega ao banco (NUMERIC(10,2)/(12,2) arredonda) -- quem recusa
-- >2 casas sem arredondar em silencio e o app.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se
-- houver linha historica com NaN; o saneamento do legado segue o
-- ciclo das ondas 8/21/23/24/25/26 -- auditoria somente-leitura
-- (tools/supabase/audit-mobility-money-constraints.sql), correcao
-- das linhas apontadas e VALIDATE CONSTRAINT na migration
-- 20261212350000, que falha fechado se o historico ainda estiver
-- sujo. Nenhuma correcao de saneamento roda aqui: valor historico
-- e decisao de dados do admin. As tabelas nasceram da linhagem,
-- entao nenhuma guarda de ausencia e nenhuma criacao de tabela
-- -- diferente de promotions/coupons.

ALTER TABLE public.pricing_rules
  ADD CONSTRAINT pricing_rules_base_fare_not_nan
    CHECK (base_fare <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT pricing_rules_price_per_km_not_nan
    CHECK (price_per_km <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT pricing_rules_price_per_minute_not_nan
    CHECK (price_per_minute <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT pricing_rules_minimum_fare_not_nan
    CHECK (minimum_fare <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT pricing_rules_maximum_fare_not_nan
    CHECK (maximum_fare IS NULL
           OR maximum_fare <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.pricing_additional_fees
  ADD CONSTRAINT pricing_additional_fees_amount_not_nan
    CHECK (amount <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.mobility_price_quotes
  ADD CONSTRAINT mobility_price_quotes_amount_not_nan
    CHECK (amount <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.ride_requests
  ADD CONSTRAINT ride_requests_suggested_price_not_nan
    CHECK (suggested_price IS NULL
           OR suggested_price <> 'NaN'::numeric) NOT VALID,
  ADD CONSTRAINT ride_requests_final_price_not_nan
    CHECK (final_price IS NULL
           OR final_price <> 'NaN'::numeric) NOT VALID;

ALTER TABLE public.driver_routes
  ADD CONSTRAINT driver_routes_price_per_seat_not_nan
    CHECK (price_per_seat <> 'NaN'::numeric) NOT VALID;
