import { readResponseJsonBounded } from "../_shared/bounded-response.mjs";
import { boundedFetchInit } from "../_shared/bounded-fetch.mjs";

const DEFAULT_STATUS_CONTEXT = "Vercel";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(name + " is required to verify production deployment status.");
  }
  return value;
}

const repository = requireEnv("GITHUB_REPOSITORY");
const sha = requireEnv("GITHUB_SHA");
const token = requireEnv("GITHUB_TOKEN");
const statusContext =
  process.env.RELEASE_DEPLOYMENT_STATUS_CONTEXT?.trim() || DEFAULT_STATUS_CONTEXT;
const apiOrigin = (process.env.GITHUB_API_URL?.trim() || "https://api.github.com").replace(
  /\/+$/,
  "",
);
const statusUrl = new URL(
  apiOrigin + "/repos/" + repository + "/commits/" + sha + "/status",
);

if (statusUrl.protocol !== "https:") {
  throw new Error("GitHub API URL must use HTTPS.");
}

// Bearer no header: timeout de 30s e redirect recusado via política
// única das ferramentas (onda 19) — antes só o redirect era declarado
// e um servidor que nunca responde pendurava o job.
const response = await fetch(
  statusUrl,
  boundedFetchInit(
    {
      headers: {
        accept: "application/vnd.github+json",
        authorization: "Bearer " + token,
        "x-github-api-version": "2022-11-28",
      },
      cache: "no-store",
    },
    30_000,
  ),
);

if (!response.ok) {
  throw new Error(
    "Could not read deployment status for " +
      sha +
      ": GitHub API returned HTTP " +
      response.status +
      ".",
  );
}

// Teto de 1 MB durante a leitura (onda 18): o status do commit é um
// JSON pequeno; corpo maior é resposta fora do contrato.
const payload = await readResponseJsonBounded(response, 1024 * 1024);
const statuses = Array.isArray(payload?.statuses) ? payload.statuses : [];
const providerStatus = statuses.find(
  (status) => status?.context === statusContext,
);

if (!providerStatus) {
  console.log(
    "[release-deployment] no " +
      statusContext +
      " commit status yet; release identity polling remains authoritative.",
  );
  process.exit(0);
}

const state = String(providerStatus.state ?? "unknown");
const description = String(providerStatus.description ?? "no description");
console.log(
  "[release-deployment] " +
    statusContext +
    " status=" +
    state +
    " description=" +
    description,
);

if (state === "failure" || state === "error") {
  throw new Error(
    "Production deployment provider rejected commit " +
      sha +
      " (" +
      statusContext +
      "): " +
      description,
  );
}
