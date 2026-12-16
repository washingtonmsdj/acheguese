# Serviços — onda-pc (13/12/2026, reposição do despertador 06:46)

Base: `32bb92e` (HEAD atual do clone; SSOT lida antes de começar). Sem commit/push, sem uso do PC (SSOT: entrega local em patch + relatório).

## Defeito provado (vermelho-antes)

O selo de **verificado** (`BadgeCheck`) era exibido para profissionais **não verificados** nos dois cards de listagem de Serviços:

1. `ServicosLandingPage.tsx` (`ProfessionalCard`): o badge era renderizado **incondicionalmente** — todo profissional da vitrine parecia verificado, contradizendo a própria página, que conta `is_verified` separadamente nas estatísticas, e o texto "Profissionais verificados aparecem identificados no perfil e nos resultados".
2. `ServiceCard.tsx` (usado em `ServicesList`): o mesmo `BadgeCheck` era disparado por **nota** — `(professional.rating ?? 0) >= 4.5` — marcando como "verificado" quem só tinha nota alta.

Referência correta no mesmo módulo: `ProfessionalHeader.tsx` condiciona o selo a `professional.is_verified &&`, e `mapProfessionalToItem` já expõe `is_verified` — o dado existia; faltava o gate nos cards.

Spec nova `tests/regression/services-verified-badge-onda-pc.test.ts` na base limpa: **2 failed / 2 passed** (falham exatamente as duas asserções do defeito).

## Correção na raiz

- Landing: badge envolvido em `{pro.is_verified && (...)}`.
- `ServiceCard`: gate trocado de `rating >= 4.5` para `professional.is_verified`.
- Sem dado inventado, sem mudança de layout/dados; comentários no código registram a regra (BadgeCheck = verificado, nunca nota).

## Provas

- Verde: spec nova **4/4** + vizinha `ssot-services-creation-chrome-visual` **3/3** (vitest só nos arquivos alvo, timeout 280s, worktree própria; `node_modules` emprestado por symlink de worktree irmã na mesma base e removido depois).
- Apply-check (SSOT): patch aplica limpo na base `32bb92e` a partir da raiz, 3 arquivos **byte a byte idênticos** (`cmp`), spec **4/4 verde na árvore aplicada**.
- Nenhum `vitest`/`vite`/`tsc` de projeto inteiro deixado rodando; worktrees da lane removidas ao fechar.

## Entrega

- Patch: `servicos-onda-pc-verified-badge.patch` (2 arquivos de produto + 1 spec nova)
- Relatório: este arquivo

## Próximos candidatos (não tocados)

- `ServiceCard.tsx`: `const isAccepting = true;` hardcoded exibe "Disponivel" sempre — `ProfessionalItem` não carrega `is_accepting_clients` (o detalhe carrega); corrigir exige plumbagem no view-model e decisão sobre a view pública `public_professional_search` filtrar ou não quem não aceita clientes.
- Cards exibem `pro.category` cru (id, ex.: `eletricista`) em vez de `getServiceCategoryLabel(...)`.

## Ressalvas

- Base usada foi o HEAD vivo `32bb92e`, não o `465e1d6` citado na SSOT (a main local avançou com as ondas-pc; patches vizinhos do mesmo dia usam a mesma base).
- A worktree `servicos4-wt` (outra lane, `professional.mappers`) não foi tocada — só o `node_modules` dela foi linkado temporariamente para rodar o vitest alvo.
