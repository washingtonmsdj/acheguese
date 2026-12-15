/**
 * Classes de tabela (SSOT).
 *
 * Fonte unica das classes estruturais de tabela: o primitivo
 * `src/shared/components/ui/table.tsx` consome daqui e tabelas cruas
 * (admin) reaproveitam `base`/`wrapper` em vez de redeclarar
 * "w-full text-sm" na mao. Densidade (padding de celula) continua
 * decisao de cada superficie; estrutura e estado, nao.
 *
 * A linha selecionada usa `data-[state=selected]` (atributo que o
 * consumidor marca na linha). A grafia anterior `date-[state=selected]`
 * nao casava com nada e a selecao nunca pintava.
 */
export const TABLE_CLASS_NAMES = {
  wrapper: "relative w-full overflow-auto",
  base: "w-full caption-bottom text-sm",
  header: "[&_tr]:border-b",
  body: "[&_tr:last-child]:border-0",
  footer: "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
  row: "border-b transition-colors duration-200 data-[state=selected]:bg-muted hover:bg-muted/50",
  head: "h-12 px-4 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0",
  cell: "p-4 align-middle [&:has([role=checkbox])]:pr-0",
  caption: "mt-4 text-sm text-muted-foreground",
} as const;

export type TableClassNameSlot = keyof typeof TABLE_CLASS_NAMES;
