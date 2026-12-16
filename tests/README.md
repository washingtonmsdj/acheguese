# Testes

Este diretório reúne as suítes de teste não co-localizadas do Achegue-se.

A organização é por **responsabilidade**, não por fase histórica de implementação. Testes unitários que pertencem diretamente a um módulo/service podem continuar co-localizados em `src/**`.

## Estrutura canônica

```text
tests/
├── architecture/   # boundaries, SSOT, ownership e ratchets estruturais
├── e2e/            # Playwright e contratos end-to-end versionados
├── fixtures/       # fixtures reutilizáveis
├── helpers/        # helpers compartilhados entre suítes
├── integration/    # banco, Supabase e integração entre componentes/services
├── operational/    # gates e verificações operacionais
├── regression/     # regressões funcionais/estruturais já corrigidas
├── scripts/        # testes de scripts e tooling
├── security/       # autorização, LGPD, secrets e hardening
├── ssot-*.test.ts  # suíte SSOT transversal (contratos visuais/de fronteira)
├── setup.ts        # setup global do Vitest
└── README.md
```

## Regra para a raiz de `tests/`

A raiz de `tests/` é reservada à **suíte SSOT transversal**: os arquivos `ssot-*.test.ts` (contratos visuais e de fronteira que cruzam módulos), executados por `npm run test:ssot` e pelo job Runtime Tests do CI. Nenhum outro `*.test.*` ou `*.spec.*` é permitido diretamente em `tests/`.

O guard `tests/architecture/test-root-layout-ratchet.test.ts` trava a lista exata dos arquivos `ssot-*.test.ts` da raiz: teste novo da suíte entra na lista do guard no mesmo PR, e qualquer arquivo fora do padrão reprova. A dívida histórica de testes soltos fora dessa suíte foi removida em 2026-08-26.

O último legado, `mobility-integration.test.ts`, foi movido para `tests/integration/mobility/mobility-integration.test.ts`; seus imports dinâmicos de `src` foram normalizados de `../src/...` para o alias `@/...`.

Os guards SSOT de Posts, rotas públicas, shell público, copy territorial e Tourist Points também foram consolidados em `tests/regression/**`.

## Convenções

- `architecture/`: prova regras de dependência, ownership, SSOT e ausência de superfícies legadas.
- `integration/`: pode depender de serviços, banco ou ambiente integrado; deve deixar a dependência explícita.
- `regression/`: protege comportamento que já quebrou ou uma dívida que já foi corrigida.
- `security/`: protege autorização, identidade, RLS/RPC, exposição de secrets, LGPD e segurança operacional.
- `e2e/`: fluxos end-to-end; fixtures mutáveis devem ser identificáveis como fixtures técnicas e nunca depender implicitamente de dados reais de produção.

Prefira imports por alias `@/` para código em `src/`. Imports relativos que dependem da profundidade física do teste não devem ser reintroduzidos.

## Provenance de fixtures E2E

Clients operacionais criados por `tests/helpers/operational-env.ts` aplicam provenance técnica aos writes autorizados de `business_data`:

```json
{
  "source": "e2e",
  "source_kind": "technical_fixture"
}
```

Metadata funcional existente é preservada. Para clients anon, o enriquecimento só é aplicado quando o alvo de mutação está explicitamente aprovado como ambiente E2E isolado. Isso identifica fixtures; não substitui os guards de segurança contra Production.

## Execução

A autoridade dos comandos é o `package.json`. Para a suíte Vitest geral:

```bash
npm run test
```

Para um arquivo ou diretório específico:

```bash
npx vitest run tests/architecture/
npx vitest run tests/security/
npx vitest run caminho/do/teste.test.ts
```

Playwright e gates especializados devem ser executados pelos scripts versionados do `package.json`, sem inventar comandos paralelos.

### Semântica dos scripts agregadores

| Script | O que roda | Quando usar |
| --- | --- | --- |
| `npm run test` | Suíte Vitest geral (unitários co-localizados em `src/**` + `tests/**`, exceto `tests/e2e/**`) | Prova unitária/estrutural completa |
| `npm run test:e2e` | Todos os specs Playwright de `tests/e2e/**` no projeto `chromium`, respeitando os `testIgnore` do `playwright.config.ts` (lifecycle autenticado só com env explícita; specs mutantes só com alvo de mutação seguro) | Prova E2E completa do ambiente atual |
| `npm run test:all` | `test` + `test:e2e`, nessa ordem | Fechamento local completo; é longo e serial, não é gate de PR |
| `npm run test:smoke` | `test:ssot` + `test:regression` + `test:e2e:mvp` (seleção pública determinística) | Checagem rápida antes de abrir PR |
| `npm run test:e2e:mvp` / `test:e2e:ci` | Seleção E2E pública determinística usada pelo CI | Reproduzir o gate E2E do CI |
| `npm run test:e2e:tourist-points` | Somente `tests/e2e/tourist-points.spec.ts` | Spec isolado (era o antigo `test:e2e`) |
| `npm run test:coverage` | Seleção unitária pura dos roots ativos do MVP (82 arquivos) com coverage v8 incluindo todo o código desses roots | Medir cobertura real; pisos medidos em 2026-12-14 (statements 23, branches 20, functions 27, lines 24) travados em `tools/release/run-coverage.mjs` |

Nenhum workflow de PR chama `test:all` ou `test:e2e`: o CI usa seleções curadas (`test:e2e:ci`, `test:mvp:unit`, gates SSOT/Heavy). Ampliar os agregadores não aumenta o custo do CI; só torna o nome honesto para quem roda localmente. O guard `tests/architecture/test-scripts-coherence.test.ts` trava essa semântica.

Scripts `test*` fora do CI (41 no tip: 37 da medição em `2a8c041` + `test:coverage`/`test:certify:modules`/`test:impact*` manuais; subconjuntos Vitest/E2E manuais, agregadores locais, watch/ui/report) estão classificados no guard `tests/architecture/test-scripts-orphan-ratchet.test.ts`: script novo fora do CI reprova até ser ligado a um workflow ou classificado conscientemente, e script apontando para arquivo inexistente reprova sempre.

### Seleção por impacto (triagem de PR)

`npm run test:impact -- --base origin/main` lista os testes que o diff toca: importadores do arquivo alterado (grafo reverso, incluindo `vi.mock`), guards que citam o caminho como texto e testes co-localizados. `npm run test:impact:run -- --base origin/main` executa essa seleção. É fail-closed: arquivo global (package/lock, configs, setup, workflows) ou código sem teste relacionado escala para a suíte completa; migração seleciona `tests/security` + `tests/architecture`; doc seleciona guard que cita o caminho (sem citação, nenhum); caminho fora das regras conhecidas, `vercel.json`/`supabase/config.toml`/`.env*` e grafo truncado no teto de saltos escalam para a suíte completa — nunca fecham em "nenhum teste" por desconhecimento. Mudança em `tools/` ou `supabase/functions/` (Edge/`_shared`) soma sempre `tests/scripts` + `tests/security` aos relacionados. Spec e2e selecionado é listado, não executado pela ferramenta. O spec da própria ferramenta roda em `test:mvp:architecture`. Seleção por impacto é triagem rápida antes/durante o PR e **não substitui** os checks canônicos (Heavy, SSOT Enforcement, All Tests, Canonical, security-scan).

## Critério de organização

Um move de teste só é considerado concluído quando:

1. o arquivo está no diretório owner correto;
2. imports relativos quebráveis foram normalizados quando necessário;
3. scripts/docs que usam path literal foram atualizados no mesmo corte;
4. o path antigo foi removido;
5. nenhum segundo SSOT ou wrapper desnecessário ficou para trás.

> Estado estrutural atualizado em 2026-08-26. Este documento descreve organização; não certifica que CI, E2E, banco ou deploy passaram para o SHA atual.
