# Certificacao por modulo ativo — relatorio (#50)

Fonte da verdade executavel: `tools/ci/module-certification.manifest.json`.
Gate: `npm run test:certify:modules -- --changed <arquivos do PR>` roda so as
specs dos modulos tocados e reprova se spec declarada sumir ou quebrar.
`--all` roda os quatro; `--dry-run` so imprime a selecao. Nenhum workflow novo:
um job existente chama o script com a lista de arquivos alterados.

| Modulo | Rota | Offline | Live | Evidencia |
|---|---|---|---|---|
| services | /servicos | certified | blocked-660-305 | T1: 6 specs, 36 testes |
| gastronomy | /gastronomia | certified | blocked-660-649 | T2: fluxo publico 41/41, doc proprio |
| events | /agenda | certified | blocked-660-305 | T3: agenda/check-in/organizador, doc proprio |
| business | /comercio | partial | blocked-660-305 | T4 em andamento; fronteira gastronomia/comercio travada |

Live nao e certificado para nenhum modulo: depende da linhagem de migracoes
certificada (#660), do data plane estavel (#305) e, em gastronomia, do
rollout do broker (#649). Declarar live antes disso seria selo otimista,
proibido pela #50. O teste `module-certification-gate` trava essa regra.

Aceite da T5: PR tocando `src/modules/professionals/` seleciona `services`
e reprova com spec quebrada; PR sem modulo ativo nao roda nada e sai 0.
