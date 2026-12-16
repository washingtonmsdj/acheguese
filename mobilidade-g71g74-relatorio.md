# Mobilidade — Emergência/Read-Models: varredura G71, G73, G74

- Lane: mobilidade-emergencia · Onda: onda-despertador-0218 (16/12/2026 02:18 -03)
- Base: main atual `aa61167` do clone `~/workspace/acheguese-remoto`, em worktree própria dentro de `~/workspace` (`acheguese-mob-emerg-wt`, removida ao fechar), node_modules por symlink de worktree íntegro (`acheguese-empresas-wt`). Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Alvo

2 arquivos cobrindo as 3 specs pedidas (G73 e G74 dividem o mesmo arquivo):

- `MobilitySafetyLifecycleAuthorityG71.test.ts` — "G71 safety lifecycle forensic authority", 7 testes.
- `MobilityDriverPrivateReadModelsG73G74.test.ts` — "G73/G74 private driver read models", 10 testes.

São as specs que a lane anterior (entregas G69–G82) excluiu do alvo dela e apontou como candidatas de lane própria: G71 é de segurança (ciclo de vida), G73/G74 são read models privados do motorista.

## Resultado — auditoria verde, sem patch

Rodada alvo única em árvore limpa (`--pool=forks --maxWorkers=1`, timeout 280s, TMPDIR local do worktree):

- **2 arquivos, 17/17 testes verdes** (G71: 7/7; G73/G74: 10/10), duração ~13,5s.

Nenhum vermelho-antes: não houve spec defasada nem defeito de produto a corrigir nesta lane. Nenhum arquivo de produto ou de spec foi tocado — portanto **não há patch nesta entrega** (patch vazio por desenho da tarefa: tudo verde = relatório de auditoria verde).

## VM limpa

- No máx. 1 vitest desta lane por vez (vaga conferida antes de rodar: 0 rodadas ativas no instante da rodada); sem `tsc` de projeto, sem build, sem preview.
- Worktree e symlink de `node_modules` removidos ao fechar.

## Ressalvas

- As specs são de texto-fonte/autoridade (mesmo padrão das lanes vizinhas): verdes provam o material e os invariantes codificados, não o funcionamento ao vivo do módulo, que segue `paused` até decisão do dono.
- Nada inventado; nenhuma ativação de módulo; integração/commit seguem com o coordenador.
