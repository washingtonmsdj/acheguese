import type { ReactNode } from "react";
import { MotionConfig } from "framer-motion";

/**
 * Configuracao global de movimento (framer-motion).
 *
 * `reducedMotion="user"` faz a biblioteca desligar animacoes de
 * transform (x/y/scale/rotate, whileHover/whileTap) e de layout
 * (layout/layoutId) para quem pede menos movimento no sistema
 * operacional. Opacidade e cor continuam animando: e o comportamento
 * documentado da biblioteca e preserva o feedback de entrada/saida
 * sem deslocamento. O CSS global (accessibility-core.css) ja cobre
 * animacao/transicao CSS; este provider cobre a animacao em JS, que
 * CSS nenhum alcanca.
 *
 * Sem este provider o padrao da biblioteca e `reducedMotion: "never"`
 * e nenhuma das ~125 superficies com motion respeita a preferencia.
 *
 * Posicao na arvore: montado nos dois shells lazy (PublicRuntimeShell
 * e FullAppRuntimeShell), nunca em main/App/AppRuntime. Importar
 * framer-motion na entrada puxaria o chunk vendor-motion inteiro
 * (~123 KiB raw) para a carga critica da raiz publica enxuta
 * (onda 175). O carve-out em vite.config.ts isola os modulos do
 * MotionConfig num chunk pequeno (vendor-motion-config), para o
 * shell publico nao pagar a biblioteca inteira antes da home.
 *
 * Limite conhecido: a preferencia e lida na montagem (o
 * useReducedMotion da biblioteca nao reage a troca no meio da
 * sessao). Trocar a configuracao do sistema exige recarregar, igual
 * ao comportamento da propria biblioteca.
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
