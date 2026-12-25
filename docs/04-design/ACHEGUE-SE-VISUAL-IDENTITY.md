# Identidade visual do Achegue-se

## Fonte de verdade

A autoridade executável é `src/index.css`: cores, letra, estados e temas moram lá. `tailwind.config.ts` só expõe essas variáveis em classes, e `src/styles/theme.ts` só as expõe para uso programático. Nenhuma tela define cor ou letra própria.

A letra é uma só, **Figtree**, em títulos, corpo, formulários, navegação e marca. O arquivo é servido pelo próprio site (`src/styles/fonts/figtree-latin.woff2`, licença ao lado), sem pedir nada a terceiros. O stack é `--font-sans`; `--font-heading` aponta para ele.

## A ideia

Papel branco, tinta escura e um azul de ação. A vida vem do assunto: cada assunto tem uma cor, e ela é a mesma na casa do morro, no selo, na faixa, no botão e na tela aberta. Isso vale para qualquer bairro ou cidade nova, porque a cor é do assunto e não do lugar.

## Cores de base

| Uso | Token | Claro | HSL claro | Escuro |
| --- | --- | --- | --- | --- |
| Papel | `--territory-canvas` | `#FFFFFF` | `0 0% 100%` | `#101319` |
| Apoio | `--territory-raised` | `#F6F7F9` | `220 24% 97%` | `222 16% 17%` |
| Tinta | `--territory-ink` | `#161B27` | `222 28% 12%` | `#EDEFF3` |
| Tinta suave | `--territory-muted` | `#575E6B` | `220 10% 38%` | `#A9AFBC` |
| Tinta média | `--territory-muted-strong` | `#3D4451` | `220 14% 28%` | `220 14% 80%` |
| Ação | `--territory-brand` | `#0F4FFF` | `224 100% 53%` | `#7AA2FF` |
| Texto sobre a ação | `--on-brand` | `#FFFFFF` | `0 0% 100%` | `#0A1229` |
| Linha | `--territory-border` | `#DEE1E7` | `220 16% 89%` | `222 14% 22%` |
| Estrela de avaliação | `--territory-star` | ver CSS | ver CSS | `42 96% 62%` |

Sobre cor cheia use sempre o par: `bg-territory-brand` com `text-territory-on-brand`, e cor de estado com `text-territory-on-status`. `text-territory-on-image` é só para texto em cima de foto.

## Cores por assunto

Ficam em `src/styles/subjects.css`, ligadas por `data-subject`. Dentro de `.community-subject`, quem já usa os tokens do site muda de cor sozinho.

| Assunto | Chave | Onde mais aparece |
| --- | --- | --- |
| Favor | `favor` | rosa; cultura |
| Alerta | `alerta` | laranja; gastronomia |
| Pergunta | `pergunta` | azul; comércio |
| Recomendação | `recomendacao` | verde; serviços |
| Evento | `evento` | roxo; agenda |
| Desapego | `desapego` | azul-petróleo; oportunidades |
| Achados | `achados` | mostarda; população |
| Zeladoria | `civic_report` | índigo |
| Enquete | `enquete` | oliva |

Estado não é assunto: erro, sucesso, aviso, informação e foco usam `--semantic-*`.

## Temas

- Claro e escuro têm valores próprios; o escuro não é uma inversão.
- Alto contraste: `src/styles/accessibility-core.css` troca os tokens por uma paleta única de preto e branco. Nenhuma tela tem remendo próprio de alto contraste.
- A barra do navegador acompanha o papel: `#FFFFFF` no claro e `#101319` no escuro.

## Forma

- Botão principal: pílula, 48px de altura. Toda área de toque tem no mínimo 44px.
- Separe com espaço e linha fina, não com caixa dentro de caixa.
- Sem degradê, sem rótulo em maiúsculas acima do título, texto de leitura a partir de 13px.
- Pesos: 400 no texto, 500 nos controles, 600 nos títulos.
- Tela de uma mensagem só (não encontrado, falha, em breve) usa `src/shared/components/states/NoticePage.tsx`.
- Desenho do morro: `src/shared/components/branding/NeighborhoodHill.tsx`. Marca: `AchegueMark.tsx`.

## E-mails

Programas de e-mail não carregam o CSS do site. Por isso `supabase/templates/*.html` e `src/core/notifications/services/EmailService.ts` repetem, de propósito, os HEX da tabela acima. O validador confere que não divergiram.

## Contraste medido

- `#161B27` sobre `#FFFFFF`: 17,18:1.
- `#575E6B` sobre `#FFFFFF`: 6,55:1; sobre `#F6F7F9`: 6,09:1.
- `#0F4FFF` sobre `#FFFFFF`: 5,85:1.
- `#EDEFF3` sobre `#101319`: 16,15:1; `#A9AFBC`: 8,51:1; `#7AA2FF`: 7,51:1.
- Os pares de cada assunto são medidos em `src/core/community-feed/styles/communityIdentity.spec.ts`.

Ainda falta conferir com leitor de tela, zoom de 200% e teclado virtual em aparelho real. Teste automático não substitui isso.

## Validação automática

`npm run validate:visual:ssot` executa `tools/architecture/validate-visual-ssot.ts`, que também entra em `npm run validate:ssot`.

## Regra para mudanças

1. Valor global muda em `src/index.css`; cor de assunto, em `src/styles/subjects.css`.
2. Consuma por classe do Tailwind, `THEME` ou variável; não repita o valor.
3. Não carregue outra letra nem peça fonte a terceiros.
4. Confira claro, escuro e alto contraste antes de dar por pronto.
