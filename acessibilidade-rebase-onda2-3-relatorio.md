# Acessibilidade — rebase do patch onda2-3 contra a main 32bb92e

Adendo da integração/git-32. Patch original: `~/workspace/acheguese-acessibilidade-onda2-3.patch` (37 arquivos, base antiga). SSOT lida. Trabalho em worktree nova sobre `32bb92e`, sem executar pacotes do `node_modules` da worktree anterior (perímetro de risco registrado na onda-pc).

## Apply-check inicial (reproduzido)

Falhavam **3** arquivos (a integração registrou 2; o terceiro apareceu no meu check): `src/index.css:228`, `src/modules/classifieds/components/VendedorCard.tsx:91` e `src/modules/classifieds/components/sections/HorizontalSection.tsx:96`.

## Resolução por conflito (causa raiz)

1. **`src/index.css` — hunks já absorvidos pela main, descartados (não forçados).** O bloco `.light` atual já contém exatamente os valores-alvo do patch (gastronomy 39, business 29, civic 35, help 31, recommendation 29, found 33, giveaway 45 — linhas 260–293) e o bloco `@media (forced-colors: active)` já existe verbatim e ampliado (linha 3884), trazidos pelas ondas posteriores (tokens `-text` da onda 6 / par sólido da onda 7). Reaplicar seria duplicar/regridir. Arquivo **fora** do patch rebased.
2. **`VendedorCard.tsx` — drift de contexto, intenção reaplicada.** Lane posterior de classificados trocou a expressão de preço (`formatBrlNoCents(ad.price)` ternário → `classifiedPriceLabel(ad.price)`), quebrando o contexto do hunk; a mudança do patch (piso tipográfico `text-[8px]` → `text-[10px]` no preço sobre o gradiente) **não** estava na main. Reaplicada sobre o contexto atual — 1 substituição.
3. **`HorizontalSection.tsx` — mesmo drift, reaplicado.** Idem (`classifiedPriceLabel(ad.preco)`): 6 substituições de piso tipográfico (9px→10px ×2, 8px→10px ×3, 7px→10px ×1). Diff final dos dois arquivos confere linha a linha com a intenção do patch original.

Os demais 34 arquivos aplicaram limpos, sem toque.

## Entrega

Patch rebased: [acessibilidade-onda2-3-rebase-32bb92e.patch](sandbox://workspace/acheguese-remoto/acessibilidade-onda2-3-rebase-32bb92e.patch) — **36 arquivos** (37 − `index.css`), 69.524 bytes, 157 inserções / 60 deleções. Ordem de integração registrada: qualidade-mobility → comunidade-comentario → comercio-busca → **acessibilidade (este, pós-rebase)**.

## Provas

- **Apply-check da raiz do repo OK**: worktree descartável em `32bb92e` limpa + `git apply --check` + `git apply` = sucesso, e a árvore aplicada ficou **byte a byte idêntica** à worktree do rebase (`diff -r` limpo). Worktrees removidas ao fechar.
- **Specs novas conferidas estaticamente contra a árvore aplicada** (não executadas — perímetro de risco do `node_modules`; a integração roda no CI/pool):
  - `min-font-floor-contrast`: a varredura global do regex da spec sobre `src/` da árvore aplicada retorna **0 ofensores** (nenhum `text-[7-9px]`/`font-size:7-9px` restante).
  - `forced-colors-contrast`: bloco forced-colors presente com `Highlight`/`LinkText`/`ButtonText`/`:focus-visible`/`aria-pressed`; contraste dos badges claros de categoria vs. branco calculado par a par: **4,63–7,24:1** (alert 5,24) — todos ≥ 4,5:1.
- Ressalva honesta: a prova executada (vitest verde) das 2 specs fica para a integração, pelo mesmo bloqueio de execução registrado na tarefa anterior desta lane; toda a conferência possível sem executar pacotes foi feita e passou.

--agent acessibilidade --onda onda-pc
