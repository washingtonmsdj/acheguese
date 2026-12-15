# Fronteira de confiança do IP do cliente

Contrato único para rate limit por IP, IP de auditoria e `remoteip` do
Turnstile nas Edge Functions e no RPC público de analytics.

## Regra

Só **`cf-connecting-ip`** é identidade de rede, e só quando é um único
IPv4/IPv6 válido. É o header que a borda Cloudflare sobrescreve com o
IP do socket TCP; o valor que o cliente envia não sobrevive à borda.

`x-real-ip` e `x-forwarded-for` **nunca** são fallback:

- Sem garantia documentada de que o gateway os sobrescreve, o cliente
  escreve os dois. Girar o valor a cada requisição furaria o rate
  limit por IP e forjaria o IP gravado em auditoria/consentimento.
- Em `x-forwarded-for`, proxies só **anexam à direita**: o primeiro
  item é sempre texto do cliente e o último é o proxy mais próximo,
  não o cliente. Sem contagem de hops confiáveis declarada, nenhum
  item da lista é identidade.
- Header ausente, múltiplo (com vírgula) ou inválido ⇒ **null**
  (fail-closed). Rate limit cai no balde compartilhado `unknown`,
  auditoria grava `null`, Turnstile vai sem `remoteip`. Identidade
  desconhecida é preferível a identidade forjável.

Implementações: `getTrustedClientIp` em
`supabase/functions/_shared/security.ts` (fonte única; nenhuma função
lê header de IP por conta própria) e
`private.enforce_analytics_ingest_rate_limits` (migration
`20261212687000`), que antes usava o primeiro `x-forwarded-for`.

## Consequências aceitas

- Dev local e chamadas internas sem borda Cloudflare não têm IP:
  balde `unknown` compartilhado e auditoria sem IP. É o desenho, não
  um bug a "corrigir" reintroduzindo fallback.
- IP não é pessoa: CGNAT/escritório/VPN compartilham endereço. Limite
  por IP é segunda camada; onde há login, a chave principal continua
  sendo o usuário/ação.
- Se o tráfego um dia entrar por outro proxy (Worker próprio, domínio
  customizado sem Cloudflare), o IP visto é o egress desse proxy.
  Reabrir este contrato antes, não adicionar fallback silencioso.

## Probe obrigatório antes do deploy/apply

A premissa "a borda sobrescreve" precisa de prova no ambiente real
antes de publicar o lote (Edge) e de aplicar a migration (#660):

1. Chamar uma função com auditoria enviando `cf-connecting-ip`,
   `x-real-ip` e `x-forwarded-for` forjados e distintos; o IP
   gravado tem que ser o real da conexão, nunca um dos forjados.
2. Confirmar que `cf-connecting-ip` chega a
   `request.headers` no PostgREST; se não chegar, o analytics falha
   fechado (`analytics_client_ip_unavailable`) e a migration não
   deve ser aplicada até a borda ser corrigida.
3. Registrar data, ambiente e resultado aqui. Sem probe, este
   contrato é desenho, não fato de produção.
