# Mobilidade: identidade e regras (dezembro de 2026)

## Regra: moto só faz entrega

Passageiro só viaja de carro. A autoridade é o banco
(`driver_data_passenger_rides_car_only` e o trigger
`zz_mobility_enforce_passenger_vehicle`, migration `20261212655000`). A edge
`mobility-rpc` recusa o cadastro com mensagem clara, `auto-dispatch-ride`
pré-filtra, e `VehicleServicePolicy.ts` é o espelho para a interface.

## Identidade

- Saída e destino são ligados por uma ladeira (`TripPath`); os ajustes ficam em
  linhas discretas, já preenchidas (`TripOptionRow`).
- Escala de texto: 18–20 px em título, 16 no conteúdo, 14–15 no apoio.
- O andamento é a fita de três nós (`RideRibbon`). Ela só reflete o estado do
  servidor e some em cancelamento, falha ou estado desconhecido.
- Cada serviço tem uma cor (`MobilityScope`): azul para corrida, laranja para
  entrega. O escopo redefine os tokens do site; não há cor fixa nas telas.

## Preço

O valor vem de `mobility-pricing-rpc` e é mostrado antes de o pedido existir
(`useQuoteConfirmation`). A interface não calcula nem altera preço.

## Ver as telas com o módulo pausado

`VITE_MOBILITY_PREVIEW=true` no `.env.local` e `npm run dev`. A chave é ignorada
em qualquer build.

## Para ligar de verdade

1. Aplicar a migration `20261212655000` e publicar `mobility-rpc` e
   `auto-dispatch-ride`, nesta ordem.
2. Trocar as regras de preço provisórias pelas definitivas.
3. Mudar `mobility` para `active` em `productModuleRegistry.ts`.
