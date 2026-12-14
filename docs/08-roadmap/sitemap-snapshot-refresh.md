# Sitemap snapshot — refresh fora do build (#305)

## Decisão

O build de produção **não gera** o sitemap. Ele publica o snapshot
versionado `public/sitemap.xml` (+ chunks `sitemap-*.xml` quando existirem)
descrito por `tools/release/sitemap-snapshot.json` (origem, data, contagens
e SHA-256 de cada arquivo) e só valida esse snapshot antes e depois do
build (`validate-production-sitemap.mjs public|dist`).

Motivo: gerar no build acoplava todo deploy ao data plane territorial
(#305) e, em janela degradada, publicava fallback estático sem alarme.

## Refresh

```bash
npm run refresh:sitemap-snapshot
```

- Retry limitado: 3 tentativas, backoff 2s/5s, só em erro transitório
  classificado (`isTransientSitemapSourceError`).
- Origem remota obrigatória: se o inventário não vier do remoto, o refresh
  falha e **não sobrescreve** o snapshot anterior.
- Alarme: anotação `::error title=Sitemap snapshot refresh::` + exit 1.
- Sucesso: atualiza `public/sitemap.xml` e o manifesto juntos; commitar os
  dois no mesmo PR. O validador reprova hash/contagem divergentes e avisa
  (`::warning`) se o snapshot passar de 14 dias, sem quebrar o build.
- Escape de emergência `SITEMAP_ALLOW_TRANSIENT_SOURCE_FALLBACK=1` gera
  fallback, mas sai com exit 1 e não atualiza o manifesto — não commitar
  como snapshot remoto.

## Job agendado (requer permissão de workflows)

O app do GitHub deste Muse não altera `.github/workflows/**`
(`403 Resource not accessible by integration`). Um admin deve adicionar um
workflow agendado equivalente a:

```yaml
name: Sitemap Snapshot Refresh
on:
  schedule:
    - cron: "17 6 * * 1" # semanal, segunda 06:17 UTC
  workflow_dispatch:
permissions:
  contents: write
  pull-requests: write
jobs:
  refresh:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: "24"
          cache: npm
      - run: npm ci
      - run: npm run refresh:sitemap-snapshot
        env:
          # mesmos secrets públicos de leitura usados no preflight
          VITE_SUPABASE_URL: ${{ secrets.VITE_SUPABASE_URL }}
          VITE_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.VITE_SUPABASE_PUBLISHABLE_KEY }}
      - run: node tools/release/validate-production-sitemap.mjs public
      # abrir PR com public/sitemap*.xml + tools/release/sitemap-snapshot.json
      # somente se houver diff; falha do refresh = job vermelho (alarme),
      # snapshot anterior permanece publicado.
```

Até o job existir, o refresh é manual semanal ou quando o inventário
territorial de lançamento mudar (bairro/grupo/módulo ativo).
