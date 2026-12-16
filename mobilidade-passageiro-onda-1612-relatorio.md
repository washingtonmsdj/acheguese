# Lane MOBILIDADE passageiro — onda 1612 (jornada do passageiro: link público de acompanhamento)

**Fechada. Defeito real corrigido na raiz, testes verdes, apply-check confirmado, sem commit/push, zero uso do PC.** SSOT lida antes de começar; worktree dentro do workspace; teto de vitest e TMPDIR local respeitados.

## Superfície nova auditada
A projeção pública do link de acompanhamento da corrida (`SafetyRideShareService.getSharedRideData`, consumida pela página pública `/track/:token` via token bearer) — a jornada do passageiro que compartilha a corrida com um contato de confiança. As lanes anteriores julgaram criação, avaliação, denúncias, chat, transições, posição do motorista (escrita) e os read models internos de coordenadas; **ninguém tinha julgado a projeção pública** que o G122 endureceu pra identidade do motorista, mas não pras coordenadas.

## Defeito provado
`getSharedRideData` adotava `current_lat`/`current_lng` da RPC `get_shared_ride_safety_data` com **só checagem de não-nulo** (`!= null`), divergindo de todas as superfícies de leitura de mobilidade, que usam o juiz fail-closed `normalizeCoordinatePair` (par completo, finito, dentro do globo):
- latitude NaN, latitude 999 ou longitude −999 atravessavam e eram expostas na página pública (`NaN.toFixed(5)` vira o texto "NaN"; 999 vira posição falsa);
- o carimbo `location_updated_at` passava por truthiness — uma string inválida chegava à página e virava "Invalid Date" na tela de quem recebeu o link.

## Correção (1 arquivo de produção, sem migration, sem mudar assinatura)
`SafetyRideShareService` passa a julgar a localização compartilhada pelo juiz SSOT `normalizeCoordinatePair` (import direto do módulo puro, sem ciclo) + validade real do carimbo (`new Date(...)` precisa parsear). Par sujo ou carimbo inválido = **sem localização** (ausência), nunca posição inventada; os demais dados públicos (motorista/veículo/origem/destino) seguem intactos quando a localização é recusada. A fronteira G122 (só expor com status aberto de motorista confirmado) foi preservada.

## Provas
- **Vermelho-antes:** spec nova **5 failed/3 passed** — falhas exatamente em NaN, lat 999, lng −999, carimbo inválido e na fiação do juiz (verdes = caminho válido, meio-par já recusado e preservação dos demais dados, por desenho).
- **Verde:** spec nova `SafetyRideShareLocationGate.spec.ts` **8/8** (comportamental, RPC mockada); regressão `--pool=forks` **7/7** (G122 pre-accept privacy 4/4, `safety-ride-share-authority` 1/1, `SafetyEmergencyContactsService` 2/2); esbuild OK.
- **Apply-check OK** na base `aa61167` (HEAD vigente): patch aplica limpo da raiz, **2/2 arquivos byte a byte idênticos** (`cmp`), spec **8/8** na árvore aplicada. Worktrees descartáveis removidos; nenhum processo órfão.

## Entregas
- Patch (2 arquivos, 5.839 B): `mobilidade-passageiro-onda-1612-link-publico-localizacao.patch`
- Relatório: `mobilidade-passageiro-onda-1612-relatorio.md`

## Ressalvas e próximos candidatos (registrados, sem toque — a onda para aqui)
- A RPC `get_shared_ride_safety_data` segue como autoridade final no servidor; a defesa em profundidade no app não substitui um juiz equivalente no banco (mesma família da pendência G122 de migration server-side).
- Frescor da localização (posição velha exibida sob banner "ao vivo" quando o status está aberto) segue só com o carimbo exibido na página — impor teto de frescor é decisão de produto, não correção.
- Módulo `mobility` segue `paused`; política comercial/ativação seguem decisão do dono.

--agent mobilidade-passageiro --onda onda-mob-passageiro-1612
