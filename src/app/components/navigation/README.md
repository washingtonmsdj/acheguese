# Navegação do aplicativo

## Fontes canônicas

- `src/core/navigation/territoryNavigationModes.ts`: os destinos (Início, Mapa, Empresas, Perto, Busca, Conta);
- `src/core/navigation/BottomNav.tsx`: a barra de abas do celular, que consome esses destinos e guarda o contexto de cidade/bairro;
- `PublicBrandHeader.tsx`: o topo, com marca, busca e conta;
- `AppPageHeader.tsx`: o mesmo topo nas telas da conta, com avisos e mensagens.

Não criar outra lista de destinos em páginas. O que aparece deriva dos registries de lifecycle.

## Quem monta o quê

`AppLayoutSidebar.tsx` tem três casos:

1. a página traz a própria moldura (portal, Empresas, Mapa, Perto, Busca, detalhe e cadastro de empresa);
2. conversa aberta: tela inteira, sem topo nem abas;
3. o resto: `AppPageHeader`, conteúdo e `BottomNav`.

A moldura é sempre `<div>`; o `<main>` é da página.

## Regras

- Módulo pausado não aparece na navegação, mas o código continua guardado.
- Mensagens e Notificações são da plataforma; nenhuma vertical controla o lifecycle delas.
- A letra vem de `src/index.css` (Figtree); nenhum componente declara outra.
- A barra de abas respeita a área segura do aparelho e some em telas focadas.
