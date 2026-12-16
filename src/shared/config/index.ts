/**
 * Barrel export para configurações compartilhadas
 */

export * from './geolocation';
// sentry.config NAO entra no barrel: reexportar aqui faria qualquer
// import do barrel puxar a configuracao do Sentry (e, por tabela, o
// caminho do SDK) para o grafo estatico de quem importou, furando a
// fronteira lazy (sentryClient + import dinamico). Guard:
// tests/architecture/sentry-lazy-module-boundary.test.ts.
export * from './publicSupabase';
