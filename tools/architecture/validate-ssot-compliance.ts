#!/usr/bin/env tsx

/**
 * SSOT Compliance Validator
 *
 * Valida se o código segue a REGRA DEFINITIVA do SSOT
 * Baseado em SSOT_REGRA_DEFINITIVA.md
 *
 * Fail-closed (onda 338B): erro de leitura/árvore ausente/zero arquivos
 * analisados reprova (exit != 0) — antes `.catch(console.error)` e o
 * `console.warn` por arquivo transformavam qualquer falha em verde.
 * A raiz é derivada deste arquivo (não do cwd); `--root=<dir>` só para
 * fixtures/testes. Argumento desconhecido reprova.
 */

import { readFileSync, readdirSync, realpathSync, statSync } from 'fs';
import { dirname, extname, join, relative, resolve, sep } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

interface SSotViolation {
  file: string;
  line: number;
  type: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  rule: string;
  violation: string;
  suggestion: string;
}

interface SSotResult {
  violations: SSotViolation[];
  errors: string[];
  processedFiles: number;
}

const SCANNED_EXTENSIONS = new Set([
  '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs',
]);

/**
 * Colunas que guardam o usuário autenticado, não o perfil: referenciam
 * auth.users e a RLS de INSERT exige `coluna = auth.uid()`. Gravar um perfil
 * nelas quebraria a escrita. Exceção exata (arquivo + colunas):
 * se o arquivo deixar de usá-la, o gate reprova até ela sair daqui.
 */
const AUTH_USER_COLUMNS: ReadonlyMap<string, readonly string[]> = new Map([
  ['src/core/business/services/BusinessClaimService.ts', ['user_id', 'claimer_id']],
  [
    'src/core/professional/services/ProfessionalLeadService.ts',
    ['sender_user_id', 'professional_user_id'],
  ],
]);

const AMBIGUOUS = '(?:author_id|owner_id|creator_id)';
const SOCIAL_TABLES = '(?:posts|comments|likes|reviews|messages|classifieds|businesses)';

/** Remove comentários preservando strings e quebras de linha. */
function stripComments(source: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1] ?? '';
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
        out += source[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < source.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** `author\u005fid` é o mesmo identificador que `author_id`. */
function normalizeUnicodeEscapes(source: string): string {
  return source.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (match, braced, plain) => {
    const code = Number.parseInt(braced ?? plain, 16);
    const char = String.fromCodePoint(code);
    return /[A-Za-z0-9_$]/.test(char) ? char : match;
  });
}

/** Índice do `)` que fecha o `(` em `openIndex`, respeitando strings. */
function matchingParen(source: string, openIndex: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

class SSotValidator {
  private violations: SSotViolation[] = [];
  private errors: string[] = [];
  private processedFiles = 0;
  private readonly rootDir: string;

  // Contextos onde user_id é permitido (exceções). Casamento é por
  // segmento de caminho ou string exata — nunca substring: antes
  // 'author' casava a exceção 'auth' e suprimia a violação.
  private readonly ALLOWED_USER_ID_CONTEXTS = new Set([
    'notifications',
    'user_subscriptions',
    'audit_logs',
    'user_roles',
    'banned_users',
    'user_settings',
    'moderation_actions',
    'profiles', // Exceção: profiles.user_id
    'auth', // Contexto de autenticação
    'billing', // Contexto de billing
    'admin', // Contexto administrativo
    'family', // Contexto familiar usa user_id como owner técnico
  ]);

  constructor(rootDir?: string) {
    this.rootDir = rootDir
      ? resolve(rootDir)
      : resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  }

  async validateProject(): Promise<SSotResult> {
    const srcPath = join(this.rootDir, 'src');
    let srcStat;
    try {
      srcStat = statSync(srcPath);
    } catch (error) {
      this.errors.push(`src inacessível em ${srcPath}: ${(error as Error).message}`);
      return this.result();
    }
    if (!srcStat.isDirectory()) {
      this.errors.push(`src não é diretório: ${srcPath}`);
      return this.result();
    }
    this.validateDirectory(srcPath, new Set());
    if (this.processedFiles === 0) {
      this.errors.push(`nenhum arquivo analisado em ${srcPath} (erro ≠ vazio)`);
    }
    return this.result();
  }

  private result(): SSotResult {
    return {
      violations: this.violations,
      errors: this.errors,
      processedFiles: this.processedFiles,
    };
  }

  private validateDirectory(dirPath: string, visitedRealPaths: Set<string>): void {
    let realPath: string;
    try {
      realPath = realpathSync(dirPath);
    } catch (error) {
      this.errors.push(`diretório inacessível ${dirPath}: ${(error as Error).message}`);
      return;
    }
    if (visitedRealPaths.has(realPath)) {
      this.errors.push(`ciclo de diretórios (symlink) em ${dirPath}`);
      return;
    }
    visitedRealPaths.add(realPath);

    let entries;
    try {
      entries = readdirSync(dirPath, { withFileTypes: true });
    } catch (error) {
      this.errors.push(`erro ao listar ${dirPath}: ${(error as Error).message}`);
      return;
    }

    for (const entry of entries) {
      const fullPath = join(dirPath, entry.name);
      let stat;
      try {
        // statSync segue symlink: link quebrado vira erro, não silêncio.
        stat = statSync(fullPath);
      } catch (error) {
        this.errors.push(`entrada inacessível ${fullPath}: ${(error as Error).message}`);
        continue;
      }
      if (stat.isDirectory()) {
        // Só node_modules é ignorado; diretório oculto em src/ é código.
        if (entry.name !== 'node_modules') {
          this.validateDirectory(fullPath, visitedRealPaths);
        }
      } else if (stat.isFile() && SCANNED_EXTENSIONS.has(extname(entry.name))) {
        this.validateFile(fullPath);
      }
    }
  }

  private shouldSkipFile(filePath: string): boolean {
    const segments = relative(this.rootDir, filePath).split(sep);
    const base = segments[segments.length - 1] ?? '';
    return (
      segments.includes('__tests__') ||
      segments.includes('__fixtures__') ||
      /\.generated\.[^.]+$/.test(base) ||
      /\.(test|spec)\.[^.]+$/.test(base)
    );
    // Sem o antigo blanket `/types/`: runtime em types/ escapava inteiro.
  }

  private validateFile(filePath: string): void {
    if (this.shouldSkipFile(filePath)) return;
    let raw: string;
    try {
      raw = readFileSync(filePath, 'utf-8');
    } catch (error) {
      this.errors.push(`erro ao ler ${filePath}: ${(error as Error).message}`);
      return;
    }
    this.processedFiles += 1;
    const content = normalizeUnicodeEscapes(stripComments(raw));
    const seen = new Set<string>();
    const add = (
      index: number,
      type: SSotViolation['type'],
      rule: string,
      suggestion: string,
      text: string,
    ) => {
      const key = `${rule}:${index}`;
      if (seen.has(key)) return;
      seen.add(key);
      this.violations.push({
        file: relative(this.rootDir, filePath).split(sep).join('/'),
        line: content.slice(0, index).split('\n').length,
        type,
        rule,
        violation: text.trim().slice(0, 120),
        suggestion,
      });
    };

    // Regra 2: nomenclatura ambígua — chave simples, quoted, computed,
    // shorthand e com comentário/espaço entre nome e `:`/`=`.
    const ambiguousPatterns = [
      new RegExp(`\\b${AMBIGUOUS}\\s*[:=]`, 'g'),
      new RegExp(`['"\`]${AMBIGUOUS}['"\`]\\s*[:=]`, 'g'),
      new RegExp(`\\[\\s*['"\`]${AMBIGUOUS}['"\`]\\s*\\]\\s*[:=]`, 'g'),
      new RegExp(`[{,]\\s*${AMBIGUOUS}\\s*[,}]`, 'g'),
    ];
    for (const pattern of ambiguousPatterns) {
      for (const match of content.matchAll(pattern)) {
        add(
          match.index,
          'HIGH',
          'Regra 2: Nomenclatura explícita obrigatória',
          'Use author_profile_id, owner_profile_id, creator_profile_id',
          match[0],
        );
      }
    }

    // Regra 1: user.id direto no payload de insert/upsert/update,
    // inclusive multilinha (payload = argumento balanceado da chamada;
    // `.eq("user_id", user.id)` encadeado depois não é payload).
    const authUserColumns =
      AUTH_USER_COLUMNS.get(relative(this.rootDir, filePath).split(sep).join('/')) ?? [];
    const usedAuthUserColumns = new Set<string>();
    const callPattern = /\b(?:insert|upsert|update)\s*\(/g;
    for (const match of content.matchAll(callPattern)) {
      const openIndex = match.index + match[0].length - 1;
      const closeIndex = matchingParen(content, openIndex);
      if (closeIndex === -1) {
        this.errors.push(
          `parênteses não fechados em ${relative(this.rootDir, filePath)}:${content.slice(0, match.index).split('\n').length}`,
        );
        continue;
      }
      let payload = content.slice(openIndex, closeIndex + 1);
      for (const column of authUserColumns) {
        const assignment = new RegExp(`\\b${column}\\s*:\\s*user\\.id\\b`, 'g');
        const withoutColumn = payload.replace(assignment, '');
        if (withoutColumn !== payload) usedAuthUserColumns.add(column);
        payload = withoutColumn;
      }
      const userIdUse = payload.match(
        /\buser\s*\.\s*id\b|\bgetUser\s*\([^)]*\)[\s\S]{0,80}?\.\s*id\b/,
      );
      if (userIdUse && !this.isAllowedUserIdContext(filePath, payload)) {
        add(
          match.index,
          'CRITICAL',
          'Regra 1: Toda ação de domínio usa profile',
          'Use getRequiredActiveProfile() ou getActiveProfile()',
          `${match[0]}...${userIdUse[0]}`,
        );
      }
    }

    for (const column of authUserColumns) {
      if (!usedAuthUserColumns.has(column)) {
        this.errors.push(
          `exceção AUTH_USER_COLUMNS sem uso: ${relative(this.rootDir, filePath)} (${column})`,
        );
      }
    }

    // Regra 3: user_id em contexto social na mesma linha, qualquer
    // ordem e caixa (antes só `user_id.*tabela`, case-sensitive).
    const sqlPattern = new RegExp(
      `(?:\\buser_id\\b[^\\n]*\\b${SOCIAL_TABLES}\\b|\\b${SOCIAL_TABLES}\\b[^\\n]*\\buser_id\\b)`,
      'gi',
    );
    for (const match of content.matchAll(sqlPattern)) {
      if (!this.isAllowedUserIdContext(filePath, match[0])) {
        add(
          match.index,
          'CRITICAL',
          'Regra 3: user_id só em contexto global/técnico',
          'Use *_profile_id para contexto social',
          match[0],
        );
      }
    }
  }

  private isAllowedUserIdContext(filePath: string, text: string): boolean {
    const pathSegments = relative(this.rootDir, filePath)
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter(Boolean);
    if (pathSegments.some((segment) => this.ALLOWED_USER_ID_CONTEXTS.has(segment))) {
      return true;
    }
    // Tabela/contexto citado como string exata no trecho, ex. .from('notifications').
    for (const quoted of text.matchAll(/['"`]([a-z0-9_]+)['"`]/gi)) {
      if (this.ALLOWED_USER_ID_CONTEXTS.has(quoted[1].toLowerCase())) return true;
    }
    return false;
  }

  printReport(result: SSotResult): number {
    console.log('📊 RELATÓRIO DE CONFORMIDADE SSOT\n');
    console.log(`Arquivos analisados: ${result.processedFiles}`);
    console.log(`Violações encontradas: ${result.violations.length}`);
    console.log(`Erros de validação: ${result.errors.length}\n`);

    if (result.processedFiles === 0) {
      console.error('❌ Nenhum arquivo analisado (erro ≠ vazio)');
    }
    if (result.errors.length > 0) {
      console.error('Erros de varredura:');
    }
    for (const error of result.errors) {
      console.error(`❌ ERRO: ${error}`);
    }

    if (result.violations.length === 0 && result.errors.length === 0) {
      console.log('✅ PARABÉNS! Código 100% conforme com SSOT\n');
      return 0;
    }

    const groups: Array<[string, SSotViolation[]]> = [
      ['🚨 VIOLAÇÕES CRÍTICAS', result.violations.filter((v) => v.type === 'CRITICAL')],
      ['⚠️  VIOLAÇÕES ALTAS', result.violations.filter((v) => v.type === 'HIGH')],
      ['📝 VIOLAÇÕES MÉDIAS', result.violations.filter((v) => v.type === 'MEDIUM')],
    ];
    for (const [title, group] of groups) {
      if (group.length === 0) continue;
      console.log(`${title} (${group.length}):`);
      for (const violation of group) {
        console.log(`   ${violation.file}:${violation.line}`);
        console.log(`   Regra: ${violation.rule}`);
        console.log(`   Violação: "${violation.violation}"`);
        console.log(`   Sugestão: ${violation.suggestion}`);
        console.log();
      }
    }

    console.log('🎯 PRÓXIMOS PASSOS:');
    console.log('1. Corrigir violações CRÍTICAS primeiro');
    console.log('2. Consultar SSOT_REGRA_DEFINITIVA.md para padrões corretos');
    console.log('3. Executar novamente após correções');
    return 1;
  }
}

async function main(argv: string[]): Promise<number> {
  let rootDir: string | undefined;
  for (const arg of argv) {
    if (arg.startsWith('--root=')) {
      rootDir = arg.slice('--root='.length);
      if (!rootDir) {
        console.error('❌ --root exige um diretório');
        return 2;
      }
    } else {
      console.error(`❌ Argumento desconhecido: ${arg}`);
      return 2;
    }
  }
  console.log('🔍 Iniciando validação SSOT...');
  console.log('🔍 Validando conformidade SSOT...\n');
  const validator = new SSotValidator(rootDir);
  const result = await validator.validateProject();
  return validator.printReport(result);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error('❌ Validação SSOT falhou:', error);
      process.exitCode = 1;
    },
  );
}

export { SSotValidator };
export type { SSotResult, SSotViolation };
