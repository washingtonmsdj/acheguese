# Empresas-2 — onda-pc (reposição da frente Empresas, 13/12/2026) — relatório curto

**Entrega:** `empresas2-onda-pc-businesshours-ssot.patch` (base `32bb92e`, branch `empresas2-onda-pc`, worktree `~/workspace/acheguese-empresas2-wt`). Sem commit/push, conforme SSOT. Candidato nº 1 do relatório anterior (`empresas-onda-pc-relatorio.md`).

## Auditoria da 3ª cópia (`src/shared/utils/businessHours.ts`)

Eram **duas** cópias defeituosas no mesmo arquivo, exportadas pelo barrel `src/shared/utils/index.ts`:

- `isBusinessOpenNow(string)` (texto por dia): só olhava a linha do dia atual e comparava `agora >= open && agora <= close` — faixa que cruza a meia-noite (18:00 às 02:00) **nunca** abria, e a virada do dia anterior nem era consultada.
- `isOpenNow(string)` (texto livre): sombreia o nome da SSOT com assinatura incompatível (string × objeto estruturado) e, pior, terminava em **`return true`** — qualquer texto sem padrão reconhecido (fora do intervalo de dias, "Horário sob consulta", domingo em "seg a sáb") era dado como **aberto**.
- Consumidores diretos no repo: nenhum além do re-export do barrel — a correção vale pela API pública do módulo e pela convergência à SSOT, como no `isCurrentlyOpen` da onda anterior.

## Defeito provado (vermelho-antes)

Spec nova `src/shared/utils/businessHours.spec.ts` (10 testes) contra a base: **6 falhas / 4 passes** — overnight 20h, virada 01h, sábado em "segunda a sexta", 03h pós-fechamento 02:00, texto sem horário, domingo em "seg a sáb". Os 4 passes eram regressões (e a virada no texto livre, que o `return true` mascarava por acidente).

## Correção na raiz

- `businessHours.ts`: removidos os dois cálculos próprios. Novo núcleo de parsing (`isOpenFromTextSegments`): quebra o texto em trechos, resolve dias (único, intervalo "segunda a sexta", abreviados "seg a sáb", sem acento) e faixas (incl. múltiplas por dia), converte cada faixa para o formato estruturado e **delega a decisão à SSOT** `isOpenNow` (`core/business/utils/openingHoursHelpers`) — overnight e virada resolvidos lá, dia a dia. `getBusinessStatus` herda a correção via `isBusinessOpenNow`.
- Semânticas deliberadas: texto sem faixa reconhecível = fechado (some o aberto-por-padrão); trecho sem dia nomeado vale como expediente diário; "24 horas" nomeado para hoje = aberto. Nome `isOpenNow(string)` mantido por compatibilidade, com doc explícita diferenciando da SSOT estruturada.
- Intocados: `parseBusinessHours`, `formatBusinessHours`, `getClosingTime` (apresentação/sem decisão de aberto-fechado).

## Provas

- Vermelho-antes: 6 failed / 4 passed (spec nova na base).
- Verde-depois: spec nova **10/10** + `openingHoursHelpers.test.ts` **3/3** (SSOT) — vitest só nos arquivos alvo, com timeout, `--pool=forks`, TMPDIR local do worktree.
- Sintaxe do arquivo editado via esbuild isolado: OK (sem `tsc` de projeto, sem build, sem Vite).
- **Apply-check:** patch aplicado limpo em worktree fresco da base `32bb92e` a partir da raiz; os 2 arquivos byte a byte idênticos aos da lane; spec verde na árvore aplicada (13/13). Worktree de apply-check removido.

## Candidato nº 2 (só evidência, não feito)

RPC de snapshot público segue gravando `openStatus` fixo `{open:false, todayHours:null}` — confirmado também na migration mais recente da linhagem, `20261113090500_territory_first_public_snapshot_urls.sql` (linhas 166 e 493), além de `20260425000000` e seguintes. Não corrigido nesta onda: exige decisão (calcular no cliente com a SSOT × na RPC) e migration nova renumerada pela lane de integração. Atenuante registrado: a página de detalhe (`EmpresaDetailLandingPage`) já sobrepõe o status com `BusinessHoursService` (RPC `is_business_open_now`), então o impacto visível é menor que o da listagem/detalhe da onda anterior.

## Próximos candidatos

- Decidir e corrigir o `openStatus` do snapshot (acima).
- `getClosingTime` no mesmo arquivo devolve o fechamento da **primeira** faixa do texto, sem olhar o dia atual — convergir para a SSOT (`getOpeningStatus`/`getTodaySchedule`) numa próxima onda.

## Ressalvas

- Base local `32bb92e` (HEAD do clone, mesma das demais lanes onda-pc); integração/push seguem bloqueados pela SSOT — nada afirmado como integrado.
- Sem uso do PC nesta frente (trabalho leve coube na VM dentro das regras; fila do agente não foi necessária).
- Nenhuma sujeira de VM: sem Vite/preview, sem `tsc` inteiro, sem varredura na raiz; node_modules foi symlink para o worktree gastro (padrão da onda anterior), removido antes de gerar o patch — o patch contém só os 2 arquivos da frente.
