#!/usr/bin/env node

// Gate fail-closed da sitekey do Turnstile no build de producao
// (build:vercel). Antes, qualquer valor nao-placeholder passava: a chave
// dummy de teste da Cloudflare (1x000...AA sempre aprova, 2x...AB sempre
// bloqueia, 3x...FF interativa) desligava o desafio em producao com o
// gate verde, e lixo como "x" ou valor com aspas tambem. Build rodando
// na Vercel sem VERCEL_ENV reconhecido pulava a validacao em silencio.
//
// Regras:
// - Producao = VERCEL_ENV=production ou VERCEL_TARGET_ENV=production
//   (ambiente customizado de producao): exige sitekey com formato real
//   (0x + 20+ chars [0-9A-Za-z_-]); dummy, placeholder, aspas, espaco
//   interno e vazio reprovam nomeando o motivo, sem imprimir o valor.
// - Na Vercel (VERCEL=1) com ambiente fora de production/preview/
//   development: reprova — nao da para provar que nao e producao.
// - Preview/development/local: pula (dummy e legitimo fora de producao).
//
// Residuo conhecido: a secret key tem o mesmo prefixo 0x; colar a secret
// no lugar da sitekey nao e distinguivel por formato e segue fora deste
// gate (o widget falha em runtime, nao aprova em silencio).

const DUMMY_SITE_KEY = /^[123]x0{8,}[0-9A-Za-z]*$/;
const REAL_SITE_KEY = /^0x[0-9A-Za-z_-]{20,}$/;
const KNOWN_VERCEL_ENVS = new Set(["production", "preview", "development"]);

function envValue(name) {
  return process.env[name]?.trim().toLowerCase() ?? "";
}

const vercelEnv = envValue("VERCEL_ENV");
const vercelTargetEnv = envValue("VERCEL_TARGET_ENV");
const isVercelProduction =
  vercelEnv === "production" || vercelTargetEnv === "production";

if (!isVercelProduction) {
  if (process.env.VERCEL === "1" && !KNOWN_VERCEL_ENVS.has(vercelEnv)) {
    console.error(
      "LOCAL_FAILURE: build na Vercel sem VERCEL_ENV reconhecido " +
        "(production/preview/development); nao e possivel provar que " +
        "nao e producao, validacao do Turnstile nao pode ser pulada.",
    );
    process.exit(1);
  }
  console.log(
    "PASS: validacao de VITE_TURNSTILE_SITE_KEY reservada ao build de producao Vercel.",
  );
  process.exit(0);
}

const siteKey = process.env.VITE_TURNSTILE_SITE_KEY?.trim() ?? "";

if (!siteKey) {
  console.error(
    "LOCAL_FAILURE: VITE_TURNSTILE_SITE_KEY deve estar configurada no ambiente Production da Vercel.",
  );
  process.exit(1);
}

if (DUMMY_SITE_KEY.test(siteKey)) {
  console.error(
    "LOCAL_FAILURE: VITE_TURNSTILE_SITE_KEY e a chave dummy de teste da " +
      "Cloudflare (1x/2x/3x...), que aprova/bloqueia sem desafio real; " +
      "producao exige a sitekey real do widget.",
  );
  process.exit(1);
}

if (!REAL_SITE_KEY.test(siteKey)) {
  console.error(
    "LOCAL_FAILURE: VITE_TURNSTILE_SITE_KEY fora do formato de sitekey " +
      "real do Turnstile (0x + 20 ou mais caracteres, sem aspas nem " +
      "espacos); confira o valor no ambiente Production da Vercel.",
  );
  process.exit(1);
}

console.log(
  "PASS: VITE_TURNSTILE_SITE_KEY configurada para o build de producao Vercel.",
);
