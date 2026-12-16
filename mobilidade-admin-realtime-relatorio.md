# Mobilidade — Admin Realtime (G100/G108/G110/G111/G112)

- Lane: admin realtime · Onda: onda-despertador-0218 (16/12/2026) · Base: main `aa61167` (clone `acheguese-remoto`)
- Método: worktree própria em `~/workspace` sobre árvore limpa, `node_modules` por symlink de worktree íntegro, TMPDIR local, `--pool=forks`, só os 5 arquivos alvo. Sem commit/push, zero PC. Módulo mobility segue `paused`.

## Resultado da varredura (vermelho-antes provado)

Rodada inicial em árvore limpa: **15/19 verdes, 4 falhas** — todas em specs textuais, **nenhum defeito de produto**:

1. **G112 — "metric rows identity-free"**: a spec bania o literal `profile_id` em todo o método `listMetricRows()`. Na fonte, `profile_id` é só a chave de ordenação estável da paginação exaustiva (documentado no próprio serviço); o payload é `.select("rating, is_verified")` e o tipo de retorno é `Pick<…, "rating" | "is_verified">` — nenhuma identidade volta nas linhas.
2. **G112 — "presence on driver_availability"**: a spec bania o literal `driver_availability` no arquivo do reader. A palavra só aparece no comentário de cabeçalho ("presence … owned by driver_availability"); o serviço nunca consulta essa tabela.
3. **G100 — autoridade de status abertos**: a spec exigia `QUERYABLE_OPEN_RIDE_STATUSES` dentro de `admin.queries.ts`. A autoridade migrou de camada: `admin.queries` chama `adminMobilityService.getRealtimeOpenRides()` → `AdminMobilityRealtimeRideReadService.listOpenRideRows()` aplica `.in("status", QUERYABLE_OPEN_RIDE_STATUSES)`. Autoridade canônica preservada, spec defasada.
4. **G108 — "renders missing samples truthfully"**: a spec bania a substring `{metrics.avgResponseTime}min`. O dashboard já renderiza condicional (`null → "sem amostra"`); a substring aparece só dentro do template do ramo não-nulo (`` `${metrics.avgResponseTime}min` ``) — renderização verdadeira, banimento textual defasado.

G110 (RideProjection) e G111 (RideSeparation) verdes sem alteração.

## Correção (só specs, patch mínimo)

- `AdminRealtimeDriverSeparationG112.test.ts`: `profile_id` sai da lista proibida e entra assert direcionado — proibido `profile_id` dentro de qualquer `.select(...)`; banimento de `driver_availability` passa a mirar a chamada de query `("driver_availability")`.
- `AdminRealtimeMobilityAuthorityG100.test.ts`: assert passa a cobrar a delegação `getRealtimeOpenRides()` em `admin.queries` + a autoridade canônica no ride reader.
- `AdminRealtimeResponseTimeG108.test.ts`: no lugar do banimento textual, assert de que o valor só aparece no ramo não-nulo do ternário.

Nenhum arquivo de produto foi alterado.

## Provas

- Vermelho-antes: 4 falhas reproduzidas em árvore limpa (log da rodada 1).
- Verde-depois: **5 arquivos, 19/19 testes** na worktree da lane.
- Apply-check (SSOT): patch aplica limpo sobre `aa61167`, os 3 arquivos ficam byte a byte idênticos e a rodada alvo repete **19/19 verde** na árvore aplicada.

## Entrega

- Patch: `mobilidade-admin-realtime.patch` (3 specs, +16/−4).
- Próximos candidatos: demais specs textuais de mobilidade podem ter a mesma defasagem de camada (grep por constantes exigidas em `admin.queries.ts`).
- Ressalva: specs são de leitura textual de fonte (padrão da suíte); as correções miram o comportamento real sem afrouxar a intenção de cada gate.

--agent mobilidade-realtime --onda onda-despertador-0218
