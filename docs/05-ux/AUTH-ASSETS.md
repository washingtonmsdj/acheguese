# Conta e acesso — desenho das telas

As telas de conta não usam mais imagem raster. O desenho é o componente `src/app/components/auth/AuthHill.tsx`: o mesmo morro do início e da comunidade, com as cores dos assuntos.

- No celular, `AuthBrandHeader` mostra só a rua da frente (`<AuthHill street />`), numa faixa baixa no topo.
- No computador, Entrar, Criar conta, Confirmar e-mail e Recuperar acesso mostram o morro inteiro ao lado do formulário.
- As cores vêm de `[data-subject]` em `src/core/community-feed/styles/communityIdentity.css`, com par próprio no tema escuro. Não fixar cor no desenho.
- O desenho é decorativo (`aria-hidden`): nenhuma informação pode depender dele.

Os ícones funcionais do fluxo continuam no componente `AuthConceptIcon`, em HTML/CSS.

A suíte `tests/regression/auth-concept-flow.test.ts` protege esse contrato.

> Este documento mora em `docs/`, não em `public/`: tudo em `public/` é copiado verbatim para o `dist` e servido publicamente. O gate `tools/release/validate-dist-public-artifacts.mjs` reprova documentação no dist.
