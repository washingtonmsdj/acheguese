# UX — índice

> **Portal Nordeste (2026-12-14):** Comércio, Gastronomia, Serviços e Eventos
> são os domínios públicos ativos, ao lado das capabilities horizontais Mapa,
> Perto de mim, Busca, Mensagens e Notificações. A autoridade executável é
> `src/shared/config/productModuleRegistry.ts` + `lifecycleRegistry.ts`; esta
> pasta descreve experiência, não reativa domínio pausado.

## Documentos desta pasta

| Documento | Papel |
| --- | --- |
| [`HOME-SPEC.md`](./HOME-SPEC.md) | Contrato da Home/shell territorial |
| [`HOME-INVENTORY.md`](./HOME-INVENTORY.md) | Inventário de blocos permitidos/proibidos na Home |
| [`AUTH-CONCEPT-PARITY-AUDIT.md`](./AUTH-CONCEPT-PARITY-AUDIT.md) | Paridade conta/acesso com o concept aprovado |

## Mapas relacionados

- [`../FEATURE-MAP.md`](../FEATURE-MAP.md) — domínios ativos/pausados;
- [`../SCREEN-MAP.md`](../SCREEN-MAP.md) — superfícies e rotas;
- [`../06-navigation/NAVIGATION-MAPPING.md`](../06-navigation/NAVIGATION-MAPPING.md) — nomenclatura e owners de navegação;
- [`../04-design/`](../04-design/) — identidade, tokens e catálogo de conceitos;
- [`../07-modules/GASTRONOMY_PUBLIC_FLOW_CERTIFICATION.md`](../07-modules/GASTRONOMY_PUBLIC_FLOW_CERTIFICATION.md) e [`../07-modules/EVENTS_PUBLIC_FLOW_CERTIFICATION.md`](../07-modules/EVENTS_PUBLIC_FLOW_CERTIFICATION.md) — fluxos públicos certificados offline.

## Regras

- Superfície pausada não reaparece por URL direta, navegação, busca, mapa ou
  preview; o lifecycle executável decide.
- Estados loading/empty/error são reais e fail-closed: sem dado, sem inventar
  conteúdo.
- Certificação live de módulo depende da linhagem de migrações (issue #660);
  documento de UX não declara aceite live.
