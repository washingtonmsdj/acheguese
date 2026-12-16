# Mobilidade — Diretório de Motoristas/Admin (onda despertador 16/12/2026)

- Lane: mobilidade-diretorio · Base: main `aa61167` do clone `~/workspace/acheguese-remoto` (árvore limpa) · Módulo mobility segue `paused`; sem commit/push, zero PC.

## Varredura alvo (5 specs, `--pool=forks`, só arquivos alvo)

Rodada inicial: **4/5 arquivos verdes, 13/15 testes** — G106, G114, G107 e G116 verdes de primeira. `AdminDriverDetailAuthorityG85` vermelha com 2 testes (reconfirmado isolado: 2 failed / 1 passed).

## Veredito: spec defasada (não é defeito de produto)

Conferido contra a fonte, o comportamento exigido pela G85 existe e está correto — só mudou de lugar/forma numa refatoração:

1. **"loads the driver detail by canonical profile id"** — a spec exigia `AdminDriverDetailReadService.get(profileData.id)` e o gate `profileData.profile_type === "driver"` literais no hook `useAdminUserDetail.ts`. Hoje o hook delega a `AdminUserDetailService.loadModerationContext(profileData)`, e é esse serviço que faz `profile.profile_type === "driver"` → `AdminDriverDetailReadService.get(profile.id)`. O stub morto `profileService.getDriverData(` não aparece em nenhum dos dois.
2. **"does not render the retired admin driver field aliases"** — a spec exigia `driverData.total_rides_cancelled` literal na `AnalyticsTab.tsx`. A aba usa `driverData?.total_rides_cancelled ?? 0` (optional chaining, pois `driverData` é anulável ali), deriva `driverCancellationCount` e o renderiza. Os aliases aposentados (`cnh_number`, `last_online_at` etc.) seguem ausentes das duas abas.

## Correção (patch mínimo, só a spec)

`mobilidade-diretorio-motoristas.patch` — altera somente `AdminDriverDetailAuthorityG85.test.ts`: aponta as asserções de autoridade/gate para `AdminUserDetailService.ts` (mantendo a proibição do stub no hook e no serviço) e ajusta a asserção da AnalyticsTab para a forma com optional chaining. Nenhuma linha de produto tocada.

## Provas

- Vermelho-antes: árvore limpa, G85 2 failed / 1 passed (isolado, `--pool=forks`).
- Verde-depois: rodada completa das 5 specs — **5/5 arquivos, 15/15 testes**.
- Apply-check: patch aplica limpo numa worktree fresca na mesma base, arquivo byte a byte idêntico, G85 verde na árvore aplicada (3/3).

## Ressalvas

- `node_modules` da worktree foi symlink para o de `acheguese-a11y-wt-pc` (457 pacotes, vitest presente); o de `mob2-wt` segue incompleto, como avisado. Worktrees e symlinks da lane removidos ao fechar.
- Próximos candidatos: demais specs G8x–G11x de admin/mobilidade ainda não varridas nesta base.
