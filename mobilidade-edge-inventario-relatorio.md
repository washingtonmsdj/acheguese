# Mobilidade — Inventário de Edge Functions recongelado 69→70 (onda despertador 16/12/2026)

Agente: mobilidade-edge-inventario. SSOT arquivada lida antes de começar; item 4 de "Pendentes" da GIT-34 como brief. Auditoria só de leitura (sem worktree, sem vitest — brief não disputa vaga de teste; verificação por replicação estática dos specs). Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Prova da fonte (estado real hoje, HEAD `aa61167`)

- `supabase/functions/`: **70 funções** (72 diretórios − `_ai`/`_shared`; todas com `index.ts`).
- `supabase/config.toml`: **70 seções `[functions.*]`, casamento exato 1:1 com os diretórios** (sem órfãos dos dois lados) — **55 `verify_jwt = true` / 15 `false`**, e o conjunto `false` é idêntico ao `noJwtAllowlist` da policy.
- `driver-document-upload` na fonte: `rateLimitMiddleware(req, 20, 60_000)` com retorno devolvido no ato (`if (limited) return limited`), preflight OPTIONS via `getAllSecurityHeaders` (shared-direct), portão `auth.getUser` + conta operacional, segura service_role.
- `config.toml`: `[functions.driver-document-upload] verify_jwt = true`. **Sem divergência de comportamento config × fonte.**
- `EDGE_FUNCTION_AUTH_POLICY.json`: driver **já classificado** (`authenticated-broker`/Critical, serviceRoleAllowlist) pelo commit `6381d47` (13/12, já no HEAD). A união das allowlists da policy é 67 porque `ai-image`/`ai-text`/`ai-vision` não seguram a chave direto (vão pelo gateway `_ai`) — desenho, não drift.

## Onde estava o drift (só documental, nos specs congelados de `tests/security/`)

| Spec | Estado encontrado | Efeito |
|---|---|---|
| `edge-cors-preflight-onda35` | listas congeladas sem o driver; esperava 69 | **falharia**: fonte tem 70 e o driver classifica shared-direct |
| `edge-rate-limit-onda36` | `EXPECTED_LIMITS` com 69 chaves, sem o driver; esperava 69 | **falharia**: driver tem limite real `[20, 60_000]`, 1 chamada, aplicado |
| `edge-service-role-gates-onda33` | gates já com driver (67 + 3 sem chave = 70, via `6381d47`); só cabeçalho/título diziam 69/66 | assertions ok; texto congelado mentia |
| `edge-verify-jwt-onda32` | assertions dinâmicas já corretas em 70/55/15; só o cabeçalho dizia 69/54 | idem |

## Correção (patch mínimo, só inventário)

`mobilidade-edge-inventario.patch` (4 arquivos, 13+/11−, só `tests/security/edge-*-onda3*.test.ts`): driver entra em `SHARED_DIRECT` (onda 35) e em `EXPECTED_LIMITS` como `[20, 60_000]` (onda 36); contagens recongeladas 69→70 (35: 33→34 direct, "outras 67"→68; 33: 66→67 classificadas; 32: 54→55 JWT). Nenhum código de função, `config.toml` ou policy tocados.

Provas: `git apply --check` limpo sobre a árvore atual; replicação estática pós-patch confere listas congeladas × diretórios (35: 34+34+1+1=70; 36: 70 chaves = fonte; 33: 67+3 = fonte) e a classificação do driver nas três superfícies. Árvore revertida após gerar o patch (repo limpo, como herdado).

## Ressalvas

- Specs **não executados** nesta lane (brief proíbe vitest); a prova é replicação estática determinística dos próprios critérios dos specs — rodar os 4 specs é o 1º passo de quem aplicar o patch.
- Narrativas históricas dos cabeçalhos das ondas 32–36 seguem descrevendo as auditorias originais; só as contagens do inventário congelado foram atualizadas.

--agent mobilidade-edge-inventario --onda onda-despertador-0218
