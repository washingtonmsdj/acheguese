#!/bin/bash
# Integração onda1612 v2 — sequência corrigida (servicos 1,3,2; sem g84-aperto e sem at4)
WT="$1"; LOG="$2"; R=~/workspace/acheguese-remoto
cd "$WT" || exit 1
: > "$LOG"
apply_one() {
  local n="$1" p="$2"
  if git apply --check "$p" 2>>"$LOG.err"; then
    git apply "$p" 2>>"$LOG.err" && echo "$n OK-APPLY $(basename "$p")" >> "$LOG" || echo "$n FALHA-APPLY $(basename "$p")" >> "$LOG"
  else
    echo "$n FALHA-CHECK $(basename "$p")" >> "$LOG"
  fi
}
apply_one 01 "$R/integracao-git-34-cumulativo.patch"
apply_one 02 "$R/mobilidade-onda-pc-duracao-formatada.patch"
apply_one 03 "$R/mobilidade2-onda-pc-g64-spec-formatters.patch"
apply_one 04 "$R/admin-onda-pc-cupons-promocoes-stats.patch"
apply_one 05 "$R/comunidade-onda-pc-alerts-paginacao.patch"
apply_one 06 "$R/empresas-onda-pc-aberto-agora.patch"
apply_one 07 "$R/empresas2-onda-pc-businesshours-ssot.patch"
apply_one 08 "$R/empresas3-onda-pc-getclosingtime.patch"
apply_one 09 "$R/gastronomia-onda-pc-cart-checkout-currency.patch"
apply_one 10 "$R/mapa-onda-pc-canvas-classname.patch"
apply_one 11 "$R/mobilidade-admin-analytics-2.patch"
apply_one 12 "$R/mobilidade-diretorio-motoristas.patch"
apply_one 13 "$R/mobilidade-entregas.patch"
apply_one 14 "$R/mobilidade-entregas-g69g82.patch"
apply_one 15 "$R/mobilidade-onboarding-cadastro.patch"
apply_one 16 "$R/mobilidade-disponibilidade2-onda-despertador-0218.patch"
apply_one 17 "$R/mobilidade-seguranca-autoridade-onda-despertador-0218.patch"
apply_one 18 "$R/seo-perf-onda-pc-preconnect-loader.patch"
apply_one 19 "$R/servicos-onda-pc-verified-badge.patch"
apply_one 20 "$R/servicos3-onda-pc-category-label.patch"
apply_one 21 "$R/servicos2-onda-pc-accepting-clients.patch"
echo "=== status ===" >> "$LOG"
git status --porcelain | wc -l >> "$LOG"
cat "$LOG"
