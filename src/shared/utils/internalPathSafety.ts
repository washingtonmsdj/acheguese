/**
 * SSOT do predicado de caminho interno seguro.
 *
 * Módulo sem dependências (sem logger/window/config) de propósito: o
 * service worker (`public/sw.js`) é standalone e não importa de `src/`,
 * então a região marcada abaixo é copiada VERBATIM para o bloco gerado
 * do SW. Drift entre as duas cópias é barrado por
 * `tests/architecture/service-worker-notification-url.test.ts`, que
 * compara as regiões byte a byte e roda a mesma matriz de casos nos
 * dois lados. Não editar a cópia do SW à mão: editar aqui e recopiar.
 *
 * A região marcada é escrita em sintaxe JS compatível (tipos só em
 * JSDoc) para poder viver nos dois arquivos sem transformação.
 */

// <sw-shared:internal-path-safety>
const ENCODED_PATH_SEPARATOR_REGEX = /%(?:25)*(?:2f|5c)/i;

/**
 * Caminho interno seguro: começa com "/" simples, sem "\" nem separador
 * codificado (%2f/%5c, inclusive duplo %252f) no pathname. O parser de
 * URL do navegador trata "\" como "/" em esquemas especiais, então
 * "/\evil.example.com" resolveria para o host externo (open redirect
 * disfarçado de link interno).
 *
 * @param {string} input
 * @returns {boolean}
 */
function isSafeInternalPath(input) {
  if (!input.startsWith('/') || input.startsWith('//')) return false;
  const pathname = input.split(/[?#]/, 1)[0] ?? input;
  return !pathname.includes('\\') && !ENCODED_PATH_SEPARATOR_REGEX.test(pathname);
}

/**
 * @param {string} input
 * @returns {boolean}
 */
function hasControlCharacters(input) {
  for (let index = 0; index < input.length; index += 1) {
    const charCode = input.charCodeAt(index);
    if (charCode <= 31 || charCode === 127) {
      return true;
    }
  }
  return false;
}
// </sw-shared:internal-path-safety>

export { hasControlCharacters, isSafeInternalPath };
