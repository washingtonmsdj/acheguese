# Serviços-2 — onda-pc (13/12/2026, reposição da frente Serviços das 06:53)

Base: `32bb92e` (HEAD atual do clone; SSOT lida antes de começar). Sem commit/push, sem uso do PC (SSOT: entrega local em patch + relatório). Candidato herdado do relatório `servicos-onda-pc-verified-badge-relatorio.md`.

## Defeito provado (vermelho-antes)

O `ServiceCard` (listagem de Serviços) exibia **"Disponivel" para todo profissional**, inclusive quem pausou a captação de clientes:

- `ServiceCard.tsx`: `const isAccepting = true;` hardcoded alimentava o selo `Disponivel`/`Indisponivel` e a cor.
- A fonte tinha o dado, mas a plumbagem parava no meio: `Professional.is_accepting_clients` existe (core `types.ts`, preenchido por `professional.mappers.ts` com `row.is_accepting_clients ?? true` — mesmo padrão do detalhe, que já usa o campo em `ProfessionalHeader`/`ProfessionalActionButtons`), porém `ProfessionalItem` **não declarava** o campo e `mapProfessionalToItem` **não o copiava**.

Spec nova `tests/regression/services-accepting-clients-onda-pc.test.ts` na base limpa: **4 failed / 4** (2 comportamentais do mapper + view-model + card).

## Correção na raiz

- `professionalViewModels.ts`: `ProfessionalItem` ganha `is_accepting_clients: boolean`; `mapProfessionalToItem` copia `professional.is_accepting_clients` (mesma linha do `is_verified` vizinho).
- `ServiceCard.tsx`: `const isAccepting = professional.is_accepting_clients;` — sem hardcoded, com comentário registrando a regra. Layout, textos e demais gates intactos.
- Sem dado inventado: o campo já vem da fonte real (`professional_data.is_accepting_clients`); nenhum default novo foi criado nesta camada (o default `?? true` continua só no mapper core, como já era).

## Provas

- Verde: spec nova **4/4** + vizinha `tests/ssot-services-creation-chrome-visual.test.ts` **3/3** (vitest só nos arquivos alvo, timeout 280s, worktree própria; `node_modules` emprestado por symlink da worktree irmã `servicos4-wt` na mesma base e removido depois).
- Apply-check (SSOT): patch aplica limpo na base `32bb92e` a partir da raiz, 3 arquivos **byte a byte idênticos** (`cmp`), spec **4/4 verde na árvore aplicada**.
- Nenhum `vitest`/`vite`/`tsc` de projeto inteiro deixado rodando; worktrees da lane removidas ao fechar. (Primeira tentativa de worktree em `/tmp` falhou — `/tmp` a 89% de 512 MB; refeita dentro do workspace, conforme a SSOT.)

## Entrega

- Patch: `servicos2-onda-pc-accepting-clients.patch` (2 arquivos de produto + 1 spec nova)
- Relatório: este arquivo

## Nota para a lane de integração

- Este patch e o `servicos-onda-pc-verified-badge.patch` (frente anterior) tocam o mesmo `ServiceCard.tsx`, mas em trechos distintos (linha ~39 `isAccepting` × linha ~89 gate do `BadgeCheck`): sem conflito textual esperado; aplicar os dois e rodar as duas specs juntas.

## Próximos candidatos (não tocados)

- Decisão em aberto herdada: as queries públicas de listagem devem **filtrar** quem não aceita clientes ou apenas exibir "Indisponivel"? Há `.eq("is_accepting_clients", true)` em alguns caminhos de `professional.queries.ts` — auditar qual caminho alimenta `getProfessionals`/`useServicos` antes de decidir; o card agora exibe a verdade em qualquer dos casos.
- Cards exibem `pro.category` cru (id, ex.: `eletricista`) em vez de `getServiceCategoryLabel(...)` (herdado da frente anterior).

## Ressalvas

- Base usada foi o HEAD vivo `32bb92e`, não o `465e1d6` citado na SSOT (mesma ressalva das frentes vizinhas do dia).
- `ProfessionalItem` é construído só via `mapProfessionalToItem` no código de produto (grep escopado em `src`/`tests`); nenhum literal manual do tipo foi encontrado que quebrasse com o campo novo obrigatório.
