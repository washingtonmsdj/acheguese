# Mobilidade — Entregas: varredura restante G69–G82

- Lane: mobilidade-entregas · Onda: onda-despertador-0218 (16/12/2026 02:18 -03)
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, em worktree própria dentro de `~/workspace` (removida ao fechar), node_modules por symlink de worktree íntegro (`acheguese-empresas-wt` → `acheguese-a11y-wt-pc`, 457 pacotes conferidos). Sem commit/push, zero PC. Módulo mobility segue `paused`.
- Alvo (8 specs, rodada única `--pool=forks --maxWorkers=1`, timeout 280s): as specs de entrega G69–G82 que NÃO estavam no alvo da lane anterior — MobilityEmergencyDeliveryTerminalRaceG75, MobilityEmergencyDeliveryIdempotencyG76, MobilityEmergencyProviderWebhookG77, MobilityEmergencyProviderPayloadG78, MobilityEmergencyDeliverySingleAuthorityG79, MobilityEmergencyDeliveryAutonomousG80, MobilityFailedDeliveryHandoffG81, MobilityFailedDeliveryRetryG82. Fora do alvo por não serem specs de entrega: MobilitySafetyLifecycleAuthorityG71 (segurança, 0 menções a entrega) e MobilityDriverPrivateReadModelsG73G74 (read models do motorista, só 2 menções) — candidatas das suas próprias lanes.

## Vermelho-antes (árvore limpa)

3 arquivos falhando, 58/61 testes verdes (G76, G79, G80, G81, G82 verdes desde o início):

1. **MobilityEmergencyDeliveryTerminalRaceG75 + MobilityEmergencyProviderPayloadG78 — specs defasadas.** Ambas buscavam o literal `fetch('https://api.resend.com/emails'` no worker `send-emergency-email`; o worker hoje chama o provedor via `fetchWithoutRedirect('https://api.resend.com/emails', …, fetch, { timeoutMs: 15_000 })` (endurecimento anti-redirect/timeout intencional). A ordem canônica segue intacta na fonte e foi conferida por linha: `authorize_emergency_email_dispatch` (381) → `getProviderPayload(dispatching.id)` (420) → `begin_emergency_provider_attempt` (438) → URL do Resend (465). → busca trocada para o literal da URL `'https://api.resend.com/emails'`, preservando as asserções de ordem.
2. **MobilityEmergencyProviderWebhookG77 — defeito de produto.** A spec exige dependências npm modernas fixadas localmente por função; o webhook irmão cumpre (`import … from '@supabase/supabase-js'` + `deno.json` com `"@supabase/supabase-js": "npm:@supabase/supabase-js@2.116.0"`), mas o worker `send-emergency-email` importava `https://esm.sh/@supabase/supabase-js@2` (sem fixação, contornando o import map do seu próprio `deno.json`, que fixa o mesmo pacote via npm). → correção na raiz: worker passa a importar o specifier puro `'@supabase/supabase-js'`, resolvido pelo `deno.json` local fixado — 1 linha, nenhum outro arquivo de produto tocado.

## Correção

Patch mínimo em 3 arquivos (1 de produto + 2 specs): `mobilidade-entregas-g69g82.patch` em `~/workspace/acheguese-remoto/`.

## Provas

- Verde pós-patch: **8 arquivos, 61/61 testes** na worktree.
- Apply-check (SSOT): patch aplicado do zero sobre a árvore limpa `aa61167` (`git apply --check` OK, diff idêntico de 3 linhas) e a rodada repetida na árvore aplicada: **61/61 verdes** de novo.
- Regressão: só as 6 specs de emergência leem esse worker — todas nesta rodada, verdes; as 5 specs da lane anterior não tocam o arquivo.
- VM limpa: no máx. 1 vitest desta lane por vez, sem `tsc` de projeto, sem build, sem preview; worktree e symlink removidos ao fechar.

## Próximos candidatos / ressalvas

- G71 (segurança) e G73/G74 (read models do motorista) seguem sem varredura nesta lane — próximas candidatas naturais das lanes de segurança/motorista.
- O worker de emergência é lido por specs de texto-fonte: mudanças de forma de chamada (wrapper, import) quebram asserções em bloco; vale a coordenação notar o padrão ao despachar as próximas.
- Nada inventado; nenhuma ativação de módulo; integração/commit seguem com o coordenador.
