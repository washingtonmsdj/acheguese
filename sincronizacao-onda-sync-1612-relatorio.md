# Sincronização Achegue-se — auditoria dos 3 lados (16/12/2026 ~02:31–02:45 -03)

Pedido do dono: outra IA trabalhou em paralelo; sincronizar sem perder trabalho de nenhum lado, mantendo o melhor. Passos executados: só os seguros (fetch, branch de backup datada, fast-forward provado). **Nenhum push, nenhum merge de divergência.**

## Resposta curta: está atualizado?

- **Commits: SIM, agora está — e nunca houve divergência de commits.** A linhagem é uma linha só, provada por `merge-base --is-ancestor`:
  `VM aa61167` ⊂ `PC 14fb4bc` (+100 commits) ⊂ `remoto e6b30f6` (+48 commits).
- **Trabalho não commitado: NÃO está sincronizado** (nem deve ser ainda): patches/relatórios das lanes da VM e as branches `frente/*` da outra IA seguem como estoques separados, inventariados abaixo, com plano.

## O que foi sincronizado nesta onda

1. `git fetch` completo (main + as 21 branches `frente/*`; o clone da VM tinha refspec só de main — corrigido na prática via fetch explícito das `frente/*`).
2. Branch de backup local criada: **`backup/pre-sync-2026-12-16` → `aa61167`** (estado da main da VM antes do sync).
3. **Fast-forward da main local: `aa61167` → `e6b30f6`** (148 commits; prova prévia: 0 commits locais fora do remoto e **zero** colisão de nome entre os 766 arquivos mudados no remoto e os arquivos não rastreados locais). Os arquivos de entrega das lanes (patches/relatórios na raiz do clone) ficaram intactos — 81 não rastreados ao fim (eram 64 na abertura; as lanes em voo seguiram entregando durante a auditoria).
4. Nenhum worktree de lane foi tocado (as lanes em voo — motoboy, passageiro, integração — trabalham em worktrees destacados sobre `aa61167` e seguem válidas sobre a base delas).

## Lado 1 — Clone da VM (`~/workspace/acheguese-remoto`)

- main: `aa61167` → **`e6b30f6`** (= remoto). Antes: 0 à frente / 148 atrás.
- Não commitado na raiz do clone: **27+ patches e 35+ relatórios** das ondas-pc e da integração GIT-32…36 (ex.: `integracao-git-34-cumulativo.patch`, `mobilidade-entregas-g69g82.patch`, `mobilidade-admin-realtime.patch`) — trabalho das lanes da VM que **não existe no remoto**.
- 20 worktrees: os da onda atual sobre `aa61167` (motoboy, passageiro, integração, painel, realtime) e os antigos da onda-pc sobre `32bb92e` (admin2, empresas 1–3, gastro, segurança, seo, comunidade, serviços), com sujeira pequena (1–9 arquivos cada) = trabalho em andamento ou resíduo de lane, **não** commitado em branch nenhuma além das locais `*-onda-pc` em `32bb92e`.

## Lado 2 — Remoto (`washingtonmsdj/acheguese`, via conector GitHub)

- main: **`e6b30f6`** — `feat(scanner): gate de literais frágeis em guards (MVP) (#750)`, 16/12 01:18Z. Os 148 commits desde `aa61167` são o trabalho da outra IA via PRs (a11y #748, bundle #749, guard-de-guards #745, gastronomia, package, scanner…).
- **21 branches `frente/*`** (a outra IA publica por branch + PR):
  - **Já dentro da main (9):** `guard-de-guards-mvp` e `lint-test-tools` (ancestrais) + `a11y-menu-publicacao`, `embreve-superficies-ativas`, `package-scripts-orfaos-publicacao`, `package-typography-publicacao`, `t4-comercio-fluxo`, `t5-gate-certificacao-modulo`, `test-coverage-real` (todos os commits patch-equivalentes via `git cherry` = entraram por squash merge). Podem ser apagadas no remoto sem perda — **não apaguei** (decisão do dono/coordenação).
  - **Com commits únicos fora da main (12):** `a11y-a2-mvp` (2), `bundle-mvp-publicacao` (1), `bundle-mvp-publicacao2` (3), `bundle-mvp-publicacao3` (3), `fix-addon-profile-mocks` (1), `gastro-paginacao-mvp` (1), `gastro-paginacao-mvp-publicacao` (2 — **PR #752 aberto**), `gastro-superficie-mvp` (1 — PR #733 foi fechado sem merge), `gastro-superficie-publicacao` (1), `guard-de-guards-mvp-publicacao` (2), `package-impact-publicacao` (2 — **PR #751 aberto**), `remove-deps-nao-usadas` (1).
  - Atenção ao padrão da outra IA: vários temas têm **gêmeas "-publicacao"** (republicação limpa sobre base nova) — ex. `gastro-superficie-mvp` × `gastro-superficie-publicacao`, e `bundle-mvp-publicacao` × `2` × `3` são 3 gerações do mesmo tema. A "única fora da main" pode estar **substituída** pela gêmea, não perdida.
- **PRs abertos: 2** — #751 (`package-impact-publicacao`) e #752 (`gastro-paginacao-mvp-publicacao`).

## Lado 3 — Clone do PC (via Meu PC MCP; PC online, mas saturado)

- `C:\Users\ordax\Documents\GitHub\acheguese`: branch **main em `14fb4bc`** (14/12 10:44, merge do PR #711) — ancestral do remoto, **48 commits atrás** do `e6b30f6`, **nenhum commit único**.
- A ref `origin/main` do PC também está em `14fb4bc`: o PC **não faz fetch desde 14/12**. A rotina automática de sync do agente cobre só `meu-pc-mcp`, não o acheguese.
- **NÃO VERIFICADO (ressalva honesta):** o estado sujo do clone do PC — `git status` estourou 20s na listagem geral e 60s na chamada por repo e no terminal (PC saturado pelos outros chats). Os worktrees `_wt-acheg-*` do PC também não foram avaliados. Ou seja: **não há prova de trabalho não commitado no PC, nem prova de ausência** — é o único buraco da auditoria, por saturação, não por divergência.

## O que falta e o plano (sem perder nada, mantendo o melhor)

1. **PC (quando desafogar):** rodar `git status` completo no clone e nos `_wt-acheg-*`. Se limpo → `git pull --ff-only` direto (ancestral provado, perda impossível). Se sujo → inventariar arquivo a arquivo contra `e6b30f6` antes de qualquer pull. Não fazer nada no PC enquanto saturado.
2. **Branches `frente/*` únicas (12):** não mergear por aqui. O fluxo da outra IA é PR: #751/#752 seguem o curso deles. Para as sem PR e sem gêmea (ex. `a11y-a2-mvp`, `fix-addon-profile-mocks`, `remove-deps-nao-usadas`), a coordenação decide: abrir PR, republicar, ou declarar substituída — conferindo tema × gêmea antes. As 9 já dentro da main podem ser apagadas no remoto quando o dono autorizar (limpeza, não sync).
3. **Patches das lanes da VM (estoque local):** foram autorados sobre bases `465e1d6`/`32bb92e`/`aa61167`; a main andou 148 commits (766 arquivos). A lane de integração/git deve **re-rodar a sequência de apply-check sobre o novo tip `e6b30f6`** (a GIT-36 já tinha a rota provada sobre `aa61167`; o alvo agora é `e6b30f6`) e rebasear o que conflitar — patch que não aplica limpo no tip novo NÃO entra, volta pra lane dona. Nada de push sem a liberação do dono (SSOT: integração só local por enquanto).
4. **Worktrees antigos `32bb92e`:** manter como estão até a integração consumir os patches correspondentes; só então limpar.

## Provas

- `rev-list --count main...origin/main` = `0 148` antes do FF; `merge-base --is-ancestor` nos três pares (VM⊂PC, PC⊂remoto, VM⊂remoto).
- `git cherry` por branch `frente/*` (equivalência de patch × main).
- Conector GitHub: `list_commits` (tip `e6b30f6`), `list_pull_requests` (2 abertos), `list_branches`/`ls-remote` (22 refs).
- Meu PC MCP: `/health` agent_connected=true; `terminal_exec` no PC leu HEAD/branch/log do clone (39s — saturação registrada).

--agent sincronizacao --onda onda-sync-1612
