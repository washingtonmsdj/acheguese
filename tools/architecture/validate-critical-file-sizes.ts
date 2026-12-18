import { lstatSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type CriticalFileBudget = {
  path: string;
  maxLines: number;
  severity: "error" | "warn";
};

// A line budget alone is evadable by minifying a file onto one line.
// Real budgeted files average ~30-40 bytes/line; 160 leaves >4x headroom
// for legitimately long lines while still catching collapsed files.
export const MAX_BYTES_PER_BUDGETED_LINE = 160;

// Budgets are a ratchet: when a refactor shrinks a file far below its
// budget, the budget follows it down instead of silently allowing the
// file to regrow several times over. Warn budgets below were tightened
// to actual size + ~10% headroom (ProfileService 679, PostService 79,
// ProfessionalService 350, AdminProfileGovernanceService 494,
// RideOperationalService 515 lines at tightening time).
export const CRITICAL_FILE_BUDGETS: CriticalFileBudget[] = [
  { path: "src/core/profiles/services/ProfileService.ts", maxLines: 750, severity: "warn" },
  { path: "src/core/posts/services/PostService.ts", maxLines: 120, severity: "warn" },
  { path: "src/core/professional/services/ProfessionalService.ts", maxLines: 400, severity: "warn" },
  { path: "src/core/admin/services/AdminProfileGovernanceService.ts", maxLines: 550, severity: "warn" },
  { path: "src/core/mobility/core/RideOperationalService.ts", maxLines: 575, severity: "warn" },
  { path: "src/core/residence/components/ResidenceManager.tsx", maxLines: 180, severity: "error" },
  { path: "src/core/residence/hooks/useResidenceManager.ts", maxLines: 700, severity: "warn" },
  { path: "src/modules/admin/pages/AdminVagas.tsx", maxLines: 550, severity: "error" },
  { path: "src/modules/business/education/pages/EducationSetupPage.tsx", maxLines: 350, severity: "error" },
  { path: "src/modules/business/education/pages/EducationSetupSections.tsx", maxLines: 500, severity: "warn" },
  { path: "src/modules/business/gastronomy/pages/GastronomyDetailPage.tsx", maxLines: 350, severity: "error" },
  { path: "src/modules/professionals/services/pages/CadastrarServicoPage.tsx", maxLines: 350, severity: "error" },
  { path: "src/modules/professionals/services/pages/CadastrarServicoSteps.tsx", maxLines: 420, severity: "warn" },
  { path: "src/modules/classifieds/jobs/pages/PublicarVagaPage.tsx", maxLines: 650, severity: "error" },
];

export type BudgetResult = {
  budget: CriticalFileBudget;
  lines: number | null;
  bytes: number | null;
  status: "OK" | "WARN" | "ERROR";
  problems: string[];
};

// Every line terminator TypeScript itself recognizes, not just \n:
// a file joined with bare \r or U+2028/U+2029 is still thousands of
// lines to the compiler and must not read as one line here.
const LINE_TERMINATOR = /\r\n|\r|\n|\u2028|\u2029/;

export function countLines(content: string): number {
  if (content.length === 0) return 0;
  const parts = content.split(LINE_TERMINATOR);
  // A trailing terminator ends the last line; it does not start a new
  // one. "a\nb\n" is 2 lines, so a file exactly at budget with the
  // conventional final newline is within budget.
  if (parts[parts.length - 1] === "") parts.pop();
  return parts.length;
}

function validateBudgetTable(budgets: CriticalFileBudget[]): string[] {
  const problems: string[] = [];
  if (budgets.length === 0) problems.push("budget table is empty");
  const seen = new Set<string>();
  for (const budget of budgets) {
    if (seen.has(budget.path)) problems.push(`duplicate budget for ${budget.path}`);
    seen.add(budget.path);
    if (
      !budget.path ||
      isAbsolute(budget.path) ||
      budget.path.includes("\\") ||
      budget.path.split("/").includes("..")
    ) {
      problems.push(`budget path must be a repo-relative POSIX path: ${budget.path}`);
    }
    if (!Number.isInteger(budget.maxLines) || budget.maxLines <= 0) {
      problems.push(`budget maxLines must be a positive integer: ${budget.path}`);
    }
    if (budget.severity !== "error" && budget.severity !== "warn") {
      problems.push(`budget severity must be error|warn: ${budget.path}`);
    }
  }
  return problems;
}

export function evaluateBudgets(
  rootDir: string,
  budgets: CriticalFileBudget[] = CRITICAL_FILE_BUDGETS,
): { results: BudgetResult[]; tableProblems: string[] } {
  const tableProblems = validateBudgetTable(budgets);
  const results = budgets.map((budget): BudgetResult => {
    const problems: string[] = [];
    let lines: number | null = null;
    let bytes: number | null = null;
    const absolutePath = resolve(rootDir, budget.path);

    let stat;
    try {
      stat = lstatSync(absolutePath);
    } catch {
      problems.push(`critical file budget target not found: ${budget.path}`);
    }
    if (stat) {
      // A symlink can point at a small stub while the real implementation
      // grows elsewhere; a directory or special file is not source.
      if (stat.isSymbolicLink()) problems.push(`budget target is a symlink: ${budget.path}`);
      else if (!stat.isFile()) problems.push(`budget target is not a regular file: ${budget.path}`);
      else {
        const buffer = readFileSync(absolutePath);
        bytes = buffer.length;
        if (buffer.includes(0)) {
          problems.push(`budget target contains NUL bytes (binary?): ${budget.path}`);
        }
        let content: string | null = null;
        try {
          content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
        } catch {
          problems.push(`budget target is not valid UTF-8: ${budget.path}`);
        }
        if (content !== null) lines = countLines(content);
      }
    }

    const overLines = lines !== null && lines > budget.maxLines;
    const maxBytes = budget.maxLines * MAX_BYTES_PER_BUDGETED_LINE;
    const overBytes = bytes !== null && bytes > maxBytes;
    if (overBytes) {
      problems.push(
        `${budget.path} is ${bytes} bytes (byte budget: ${maxBytes} = ${budget.maxLines} lines x ${MAX_BYTES_PER_BUDGETED_LINE}); collapsing lines does not shrink a file`,
      );
    }
    // Structural problems (missing/symlink/binary/over-bytes) always
    // fail closed, even for warn-severity budgets: warn only softens
    // the line-count overage it was declared for.
    const status =
      problems.length > 0 || (overLines && budget.severity === "error")
        ? "ERROR"
        : overLines
          ? "WARN"
          : "OK";
    return { budget, lines, bytes, status, problems };
  });
  return { results, tableProblems };
}

function main() {
  // Anchor to this file's repo, never process.cwd(): running from
  // another directory must validate this tree, not whichever tree
  // happens to contain lookalike relative paths.
  const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const { results, tableProblems } = evaluateBudgets(rootDir);

  console.log("Critical file size validation report");
  console.log("");
  for (const problem of tableProblems) console.error(`ERROR ${problem}`);
  for (const { budget, lines, status, problems } of results) {
    console.log(
      `${status} ${budget.path} -> ${lines ?? "?"} lines (budget: ${budget.maxLines})`,
    );
    for (const problem of problems) console.error(`  ${problem}`);
  }

  const warnings = results.filter((r) => r.status === "WARN").length;
  const errors =
    results.filter((r) => r.status === "ERROR").length + tableProblems.length;
  if (warnings > 0) console.log(`\nWarnings: ${warnings}`);
  if (errors > 0) {
    console.error(`\nErrors: ${errors}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
