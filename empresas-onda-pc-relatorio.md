# Empresas — onda-pc (despertador 06:46, 13/12/2026) — relatório curto

**Entrega:** `empresas-onda-pc-aberto-agora.patch` (base `32bb92e`, branch `empresas-onda-pc`, worktree `~/workspace/acheguese-empresas-wt`). Sem commit/push, conforme SSOT. Nada de dado inventado.

## Defeito provado (vermelho-antes)

Empresa com expediente que cruza a meia-noite (ex.: sex/sáb 18:00–02:00, típico de bares e lanchonetes) **nunca aparecia como "Aberto agora"** — nem às 20h, nem à 01h:

- O editor de horários do próprio app aceita `close < open` ( `getScheduleError` em `core/business/utils/openingHoursPresentation.ts` só proíbe `open === close`), ou seja, o dado é válido e gravável pela edição.
- Mas a listagem (`CategoryBusinessPage.isBusinessOpenNow`, cópia local) calculava `agora >= open && agora <= close` por comparação de string — com close 02:00, o teste falha em qualquer horário. O mesmo cálculo duplicado existia no detalhe (`businessHelpers.isCurrentlyOpen`, em minutos). A virada do dia anterior nem era consultada.
- Já existia a SSOT correta e testada — `isOpenNow` em `core/business/utils/openingHoursHelpers.ts` (cobre overnight + virada) — os dois fluxos de Empresas simplesmente não a usavam. Causa raiz = duplicação fora da SSOT, não o helper.

Spec nova `businessHelpers.spec.ts` contra o código antigo: **2 falhas** (sexta 20:00 com fechamento 02:00 → `open:false`; sábado 01:00 pela virada da sexta → `open:false`), 3 passes de regressão.

## Correção na raiz

- `src/core/business/pages/CategoryBusinessPage.tsx`: removida a cópia local (switch de dia + comparação de string); `isBusinessOpenNow` agora delega a `isOpenNow` (SSOT), preservando o `null` quando não há horários (badge some, filtro "abertos" inalterado).
- `src/modules/business/company/utils/businessHelpers.ts`: `isCurrentlyOpen` delega a decisão aberto/fechado a `isOpenNow`; mantém só a montagem do `todayHours` — quando aberto pela virada, exibe o expediente do dia anterior que segue vigente (antes retornaria "Fechado hoje" contraditório).
- `src/modules/business/company/utils/businessHelpers.spec.ts` (novo): 5 testes — overnight 20h, virada 01h, fechado 01h sem virada, horário comum (regressão), dia marcado fechado.

## Provas

- Vermelho-antes: 2 failed / 3 passed na spec nova (código da base).
- Verde-depois: spec nova 5/5 + `openingHoursHelpers.test.ts` 3/3 (SSOT) + `appLayoutRouteRegistry.spec.ts` 4/4 (regressão de rotas) — vitest só nos arquivos alvo, com timeout, TMPDIR local do worktree.
- Sintaxe dos 2 arquivos editados via esbuild isolado: OK (sem `tsc` de projeto, sem build, sem Vite — regras da SSOT).
- **Apply-check:** patch aplicado limpo em worktree fresco da base `32bb92e` a partir da raiz; os 3 arquivos byte a byte idênticos aos da lane; spec verde na árvore aplicada (8/8). Worktree de apply-check removido.

## Próximos candidatos (não feitos nesta onda)

- Terceira cópia do mesmo cálculo em formato texto livre: `src/shared/utils/businessHours.ts` (`isBusinessOpenNow(string)`) também não trata faixa que cruza a meia-noite — auditar consumidores e convergir para uma única regra.
- A RPC de snapshot público grava `openStatus` fixo `{open:false, todayHours:null}` nas migrations (`20260425000000` e seguintes): o detalhe público nunca mostra "Aberto agora" a partir do snapshot — decidir se calcula no cliente com a SSOT ou na RPC.

## Ressalvas

- Base local usada: `32bb92e` (HEAD atual do clone, mesma das demais lanes onda-pc); a SSOT cita `465e1d6` como main remota travada — integração/push seguem bloqueados e nada foi afirmado como integrado.
- `isCurrentlyOpen` hoje não tem consumidor direto localizado no detalhe (o detalhe usa o snapshot via RPC); a correção vale pela API pública do módulo e pela convergência à SSOT.
- Sem uso do PC nesta frente (fila do agente não foi necessária; trabalho leve coube na VM dentro das regras).
