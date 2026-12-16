# Integração GIT-40 — pilha de mobilidade: revalidação na base nova + 16º patch provado na base antiga (onda despertador, 16/12/2026)

Agente: integracao-git. SSOT arquivada lida antes de começar; relatórios da GIT-39 e da lane mobilidade-edge-inventario lidos. **Integração só local, sem commit/push, zero uso do PC.** Método: worktree descartável própria `git40-wt` dentro de `~/workspace`, TMPDIR local, `node_modules` por symlink de `acheguese-a11y-wt-pc` (íntegro), nenhum install, apply-check + apply da raiz, nenhum patch editado nem forçado.

## 1) HEAD atual e o que mudou (aa61167 → e6b30f6)

- HEAD da main local no início e no fechamento desta rodada: **`e6b30f6`** (`e6b30f605e76ee3b071c28657339cc5f47cd8197`, "feat(scanner): gate de literais frágeis em guards (MVP) (#750)") — confirma o movimento registrado pela GIT-39; não foi movimento desta lane.
- Distância: **148 commits** entre `aa61167` e `e6b30f6`.
- Diff escopado aos 86 arquivos tocados pela pilha de 16 patches: **19 arquivos mudaram** (243+/73−). Os que importam:
  - 3 arquivos do patch nº 1 (cumulativo GIT-34): `TerritoryBusinessDetail.css` (+17), `FoodItemCard.tsx` (+26) e `tests/architecture/mobility-pricing-facade-ssot.test.ts` (+11).
  - 2 dos 4 specs do patch nº 16: `tests/security/edge-rate-limit-onda36.test.ts` e `tests/security/edge-verify-jwt-onda32.test.ts` (detalhe no item 3).
  - Os demais 14 são vizinhos sem interseção de hunk (empresas, classificados, gastronomia, professional, posts, events, comment.schema etc.).

## 2) Revalidação da pilha de 15 sobre a base ATUAL (e6b30f6) — QUEBRA no nº 1

| # | Patch | Resultado em e6b30f6 |
|---|---|---|
| 1 | `integracao-git-34-cumulativo.patch` | ❌ **FALHA** — 3 arquivos não aplicam: `TerritoryBusinessDetail.css:1`, `FoodItemCard.tsx:47`, `mobility-pricing-facade-ssot.test.ts:16` (contexto alterado pelos 148 commits acima) |
| 2–15 | duracao-formatada, g64-spec-formatters, disponibilidade2, entregas, onboarding-cadastro, seguranca-g84-aperto, admin-analytics-2, diretorio-motoristas, entregas-g69g82, aposentadorias, admin-realtime, painel-motorista, passageiro-link-publico, motoboy-g88 | ✅ todos aplicam limpos em sequência **mesmo sem o nº 1** (aplicados nesta ordem, árvore com 26 entradas) — ou seja, a quebra está isolada no cumulativo, não se propaga |

**Conclusão parcial: a pilha de 15 NÃO está provada sobre `e6b30f6`.** O cumulativo GIT-34 precisa de rebase sobre a base nova (trabalho da lane dona/coordenador — esta lane não edita patch alheio nem força apply).

## 3) 16º patch (`mobilidade-edge-inventario.patch`) sobre e6b30f6 — FALHA com causa provada: já absorvido e superado pela main

- Apply-check falha em 2 dos 4 arquivos: `edge-rate-limit-onda36.test.ts:11` e `edge-verify-jwt-onda32.test.ts:12`. Os outros 2 (`edge-cors-preflight-onda35`, `edge-service-role-gates-onda33`) aplicam limpos isoladamente (`git apply --check --include`).
- **Causa provada no diff `aa61167..e6b30f6`:** a main nova já incorporou o conteúdo do inventário nesses 2 arquivos — `driver-document-upload: [20, 60_000]` já está em `EXPECTED_LIMITS`, contagens já são 70 funções / 55 `verify_jwt = true` — e foi **além** do patch: balde de rate-limit por função+limite+janela+IP, 4ª função de segunda camada (`auth-username-login`), e gate novo `CONTROL_BEFORE_EFFECT` no spec de JWT. O patch foi escrito contra os blobs de `aa61167` (`29d0dd5`/`b6b7b75`); sobre os blobs novos o contexto não casa. **Não é defeito do patch: é obsolescência por absorção na base nova.** Não forcei nem editei.

## 4) Pilha final PROVADA — 16 patches sobre `aa61167` + specs do 16º VERDES

Reaplicada a pilha completa em worktree nova sobre `aa61167`: **16/16 patches aplicam limpos em sequência** (os 15 da GIT-39, na mesma ordem, + `mobilidade-edge-inventario.patch` como 16º), árvore final com **86 entradas** de status.

Specs de segurança do 16º patch, rodados nesta lane (a lane de inventário não pôde rodar — brief dela proibia vitest), rodada única `--pool=forks`, timeout 280s, TMPDIR local, 0 vitest rodando na VM no disparo (dentro do teto de 3):

- `edge-cors-preflight-onda35.test.ts`: **8/8** ✅
- `edge-rate-limit-onda36.test.ts`: **7/7** ✅
- `edge-service-role-gates-onda33.test.ts`: **8/8** ✅ (arquivo casa com o `.gitignore` `*service-role*` da SSOT — na integração definitiva, entra com `git add -f`)
- `edge-verify-jwt-onda32.test.ts`: **7/7** ✅

**Total: 4 arquivos, 30/30 testes passados.**

## Conclusão

- **Pilha final provada: 16 patches sobre a base `aa61167`** — os 15 da GIT-39 + o inventário de edge, com os 4 specs dele verdes (30/30) executados pela primeira vez.
- **Sobre a base atual `e6b30f6`, a pilha NÃO fecha:** nº 1 (cumulativo GIT-34) exige rebase (3 arquivos) e o nº 16 está parcialmente absorvido/superado (2 de 4 arquivos já atualizados pela main; os outros 2 — cors e service-role — ainda aplicam e seguem necessários se a integração for pela base nova).
- Próximo passo sugerido ao coordenador: decidir a base oficial da integração. Se for `e6b30f6`, despachar rebase do cumulativo GIT-34 e uma versão enxuta do patch de inventário só com os hunks de cors/service-role, revalidando os 4 specs sobre a base nova (as versões de rate-limit/JWT da main já são mais fortes que as do patch).

## Estado final e ressalvas

- Sem commit/push; worktree `git40-wt`, symlink e TMPDIR removidos; sem Vite/preview, sem `tsc` de projeto, sem build, sem varredura na raiz, sem install.
- Ressalva honesta: nesta rodada rodei só os 4 specs do 16º patch (30 testes), como manda o brief; não repeti as specs alvo dos patches 13–15 (provadas na GIT-39) nem a regressão ampla da pilha.
- Aplicação/commit na main segue travada pela SSOT até liberação do dono.

--agent integracao-git --onda onda-despertador-0218
