#!/usr/bin/env node
// Gate de certificacao por modulo ativo (#50 T5), sem workflow novo:
// um job existente chama `npm run test:certify:modules -- --changed <arquivos>`
// (ou CHANGED_FILES separado por \n) e so os modulos tocados rodam suas specs.
// --all roda os 4 modulos; --dry-run so imprime a selecao.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const manifest = JSON.parse(readFileSync(new URL("./module-certification.manifest.json", import.meta.url), "utf8"));
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const all = args.includes("--all");
const changedIdx = args.indexOf("--changed");
const changed = all
  ? null
  : (changedIdx >= 0 ? args.slice(changedIdx + 1) : (process.env.CHANGED_FILES ?? "").split("\n"))
      .map((f) => f.trim().replaceAll("\\", "/")).filter(Boolean);

if (!all && changed.length === 0) {
  console.error("[certify] nenhum arquivo alterado informado; use --all ou --changed <arquivos>");
  process.exit(2);
}

const selected = manifest.modules.filter(
  (m) => all || changed.some((f) => m.paths.some((p) => f === p || f.startsWith(p))),
);

if (selected.length === 0) {
  console.log("[certify] nenhum modulo ativo tocado; nada a certificar");
  process.exit(0);
}

let failed = false;
for (const mod of selected) {
  const missing = mod.specs.filter((s) => !existsSync(s));
  if (mod.specs.length === 0 || missing.length > 0) {
    console.error(`[certify] ${mod.id}: specs ausentes ${missing.join(", ") || "(nenhuma declarada)"}`);
    failed = true;
    continue;
  }
  console.log(`[certify] ${mod.id} (${mod.route}) offline=${mod.offline} live=${mod.live}: ${mod.specs.length} specs`);
  if (dryRun) continue;
  const run = spawnSync("npx", ["vitest", "--run", ...mod.specs], { stdio: "inherit", shell: process.platform === "win32" });
  if (run.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
