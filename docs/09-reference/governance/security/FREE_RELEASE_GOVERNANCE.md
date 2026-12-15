# Controlled Release Governance - Supabase Free

Status: ativo
Data: 2026-08-14
Owner: `washingto silva (@washingtonmsdj)`

Esta policy autoriza somente uma janela controlada de release no Supabase Free.
Ela nao declara o plano Free equivalente ao Pro e nao substitui gates tecnicos.
O SSOT executavel e
[`FREE_RELEASE_GOVERNANCE.json`](./FREE_RELEASE_GOVERNANCE.json).

Auditoria de 2026-12-14: a janela e as duas excecoes desta policy venceram em
2026-09-10 e o snapshot de recovery venceu em 2026-08-15. Nenhuma data foi
prorrogada e o plano Supabase nao foi decidido nesta auditoria; ate decisao do
dono com evidencia nova, os estados `VALID_TEMPORARY_EXCEPTION` e
`VERIFIED_COMPENSATING_CONTROL` abaixo descrevem a janela original, nao o
estado atual. O registro completo esta em
[`EXCEPTIONS.md`](./EXCEPTIONS.md), secao "Auditoria De Renovacao 2026-12-14".

## Estados Da Security Authority

| Controle                       | Estado                                                   |
| ------------------------------ | -------------------------------------------------------- |
| HIBP nativo do Auth            | `HIBP_UNAVAILABLE_ON_PLAN` / `VALID_TEMPORARY_EXCEPTION` |
| Superficie PostGIS em `public` | `VALID_TEMPORARY_EXCEPTION`                              |
| Recovery manual desta janela   | `VERIFIED_COMPENSATING_CONTROL`                          |
| PITR gerenciado                | `UNAVAILABLE_ON_PLAN` / `RESIDUAL_RISK_ACCEPTED`         |
| Excecoes de 2026-07-08         | `EXPIRED_EXCEPTION`                                      |

`CONTROL_IMPLEMENTED` so pode ser usado quando o controle existe de fato.
Excecao vencida, evidencia ausente ou achado material novo produz `BLOCKER`.

## MANUAL_RELEASE_RECOVERY_SNAPSHOT

O snapshot vigente `20260814T102848Z` e um snapshot logico manual, restauravel,
com papel `POST_POLL_HARDENING_RECOVERY_SNAPSHOT` e
cobertura de Database, Auth e Storage. O pacote privado off-device teve tamanho,
contagem, SHA-256 e readback verificados, e possui restore runbook.

Os snapshots `20260812T094356Z` (`POST_POLL_HARDENING_RECOVERY_SNAPSHOT`, 344
migrations), `20260812T044423Z` (`POST_MIGRATION_RELEASE_RECOVERY_SNAPSHOT`,
343 migrations) e `20260811T212637Z` (`PRE_RELEASE_RECOVERY_SNAPSHOT`, 339
migrations) continuam preservados. Eles sao historicos e nao podem ser usados
para afirmar freshness do remoto atual.

Este controle nao e backup gerenciado, PITR nem full platform backup. Seu RPO e
limitado a `2026-08-14T10:29:10.1307726Z`; a recuperacao e manual e o RTO nao e
garantido. Dumps, conteudo Auth, PII, secrets e identificadores privados do
destino off-device nao pertencem ao repositorio.

## Freshness

O snapshot vale por no maximo 24 horas, ate
`2026-08-15T10:29:10.1307726Z`. Um novo snapshot e obrigatorio antes de operacao
mutavel se:

- houver mudanca material em dados, schema, Auth ou Storage depois do snapshot;
- a janela de execucao ultrapassar o timestamp de validade;
- a verificacao off-device, hash ou readback deixar de ser comprovavel.

O validator local comprova somente estrutura, validade, policy e evidencia
off-device. Ele imprime `REMOTE_RECOVERY_FRESHNESS_NOT_PROVEN` e nunca se
apresenta como prova do estado remoto.

O gate remoto consulta read-only o projeto linkado e compara migration
count/latest, Auth users/identities e Storage object count/bytes. Migrations
divergentes falham automaticamente. Como o SSOT desta janela define
`REQUIRE_FRESH_RECOVERY` para Auth e Storage, divergencias nesses agregados
tambem exigem novo snapshot. A declaracao local
`NO_KNOWN_MATERIAL_CHANGE` e apenas informativa e nao suprime divergencia.

## Limite Das Excecoes

As excecoes desta janela cobrem somente HIBP nativo indisponivel no plano e a
superficie PostGIS observada no preflight. Elas nao cobrem drift, provenance,
Turnstile, CSP, Vercel inputs, TypeScript, lint, Poll, Community Interest,
Salvador nem qualquer nova mudanca tecnica.

Comando canonico:

```powershell
npm run validate:free-release-governance
npm run validate:free-release-governance:remote
```
