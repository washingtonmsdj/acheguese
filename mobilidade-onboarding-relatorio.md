# Mobilidade — Onboarding/Cadastro de Motorista — Relatório

- Lane: mobilidade-onboarding · Onda: onda-despertador-0218 (16/12/2026)
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, worktree própria, `--pool=forks`, sem commit/push, zero PC. Módulo mobility segue `paused`; nada inventado.

## Varredura alvo (5 specs)
`DriverRegistrationAuthorityG86`, `DriverRegistrationMutationRetirementG142`, `MobilityCanonicalOnboardingRoutes`, `DriverProfileCanonicalSourcesG91`, `DriverRuntimeIdentityBoundaryG90`.

## Defeito provado (vermelho-antes, árvore limpa)
- Rodada inicial: **1 failed | 4 passed (16/17 testes)** — só `MobilityCanonicalOnboardingRoutes` falhou, na linha 35: esperava `centralRoutes.motorista.cadastro` dentro de `src/modules/central/pages/CentralHubPage.tsx`.
- Causa raiz: spec defasada, não defeito de produto. O `CentralHubPage` foi reduzido ao hub de empresas (CentralRoutes: só Business/infra no MVP; mobilidade pausada) e os CTAs canônicos de ativação migraram para `src/modules/profile/components/ManagedProfilesPanel.tsx` (linhas 73/79, "Ativar como motorista/entregador" → `centralRoutes.motorista.cadastro` / `centralRoutes.motoboy.cadastro`). Prova cruzada: a spec viva `tests/ui/account-push-and-profiles-quality-contract.test.ts:93-94` já cobra exatamente essas rotas nesse painel.

## Correção na raiz (patch mínimo, só a spec)
- `mobilidade-onboarding-cadastro.patch`: em `MobilityCanonicalOnboardingRoutes.test.ts`, a fonte lida para os dois CTAs passa de `CentralHubPage.tsx` para `ManagedProfilesPanel.tsx` (variável renomeada). Nenhum arquivo de produto tocado; intenção da spec preservada.

## Provas
- Verde pós-patch: 5 specs alvo **17/17** + regressão `account-push-and-profiles-quality-contract` **10/10** = 27/27, `--pool=forks`, timeout 280s.
- Apply-check: patch aplica limpo na base `aa61167` em worktree separada, arquivo byte a byte idêntico e spec verde (3/3) na árvore aplicada.

## Ressalvas / próximos candidatos
- As outras 4 specs já estavam verdes em árvore limpa (auditoria verde nelas, sem patch).
- Sem `tsc` de projeto, sem build, sem preview; TMPDIR local dos worktrees; worktrees removidas ao fechar, sem sujeira deixada.
