# Edge Function Runtime Secrets

This is the canonical checklist for Supabase Edge Function runtime
configuration. Templates live in `.env.example`, `.env.local.example`, and
`.env.production`; public Vercel build variables belong to the Vercel
environment, while private Edge runtime values belong to Supabase secrets.
Real secret values must never be committed.

## Required Runtime Variables

Supabase:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Public origin, CORS, redirects, and cron:

- `BASE_URL`
- `ALLOWED_ORIGINS`
- `ALLOWED_REDIRECT_DOMAINS`
- `CRON_SECRET`
- `TURNSTILE_SECRET_KEY` (server-side pair of the public site key)
- `CACHE_DEBUG` (non-secret debug flag, `false` by default)
- `MOBILITY_ROUTING_BASE_URL` (public HTTPS routing base, mobility pricing)

Push notifications:

- `VAPID_PUBLIC_KEY`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_SERVICE_ACCOUNT`

Email:

- `RESEND_API_KEY`
- `RESEND_WEBHOOK_SECRET`
- `FROM_EMAIL`
- `EMAIL_FROM_DOMAIN`
- `EMAIL_FROM_NAME`

Billing:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`

Server-side rollout controls (not secrets):

- `BILLING_CHECKOUT_ROLLOUT_ENABLED=false` by default; new Stripe checkout sessions require explicit `true`.
- `TRYON_ROLLOUT_ENABLED=false` by default; Replicate Try-On generation requires explicit `true`.
- Frontend visibility does not replace these backend controls.

AI:

- `LOVABLE_API_KEY`
- `REPLICATE_API_TOKEN`
- `TRYON_REPLICATE_MODEL_VERSION`
- `TRYON_REPLICATE_HUMAN_IMAGE_URL`

Geocoding proxy:

- `NOMINATIM_BASE_URL`
- `NOMINATIM_USER_AGENT`
- `NOMINATIM_ACCEPT_LANGUAGE`
- `NOMINATIM_DEFAULT_COUNTRY`
- `NOMINATIM_DEFAULT_COUNTRY_CODES`
- `NOMINATIM_DEFAULT_FORMAT`
- `NOMINATIM_DEFAULT_ADDRESSDETAILS`
- `NOMINATIM_DEFAULT_LIMIT`

If gender-specific try-on reference images are required, configure all of:

- `TRYON_REPLICATE_HUMAN_IMAGE_MALE_URL`
- `TRYON_REPLICATE_HUMAN_IMAGE_FEMALE_URL`
- `TRYON_REPLICATE_HUMAN_IMAGE_NEUTRAL_URL`

## Security Rules

- Never use `SUPABASE_SERVICE_ROLE_KEY` as an HTTP authorization token.
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, Stripe secrets, Firebase service
  account JSON, Resend keys, Replicate tokens, or Lovable keys to browser code.
- `SUPABASE_ANON_KEY` is the server-side env name expected by Edge Functions;
  its value can be the current public publishable/anon Supabase key.
- Missing required runtime secrets must fail closed. Do not add fallback domains,
  fallback sender emails, fallback model versions, or fake provider responses.
- CORS and redirect allowlists must come from `ALLOWED_ORIGINS` and
  `ALLOWED_REDIRECT_DOMAINS`.

## Supabase Setup

Set secrets with the Supabase CLI or dashboard. Example shape:

```powershell
supabase secrets set SUPABASE_URL="https://your-project.supabase.co"
supabase secrets set SUPABASE_ANON_KEY="[public publishable or anon key]"
supabase secrets set SUPABASE_SERVICE_ROLE_KEY="[service role key]"
supabase secrets set BASE_URL="https://your-public-domain.example"
supabase secrets set ALLOWED_ORIGINS="https://your-public-domain.example"
supabase secrets set ALLOWED_REDIRECT_DOMAINS="your-public-domain.example"
supabase secrets set CRON_SECRET="[random high-entropy value]"
```

Use the same pattern for provider-specific secrets listed above.

## Verification

Before launch, run:

The server env allowlist gate
(`node tools/security/validate-server-env-allowlist.mjs`) fails when an Edge
Function reads an env var that is not allowlisted, documented here, and in
`.env.example` — or when an allowlist entry goes stale. New server env vars
must be added to all three in the same change.

```powershell
npm run security:validate
node tools/security/validate-server-env-allowlist.mjs
node tools/security/supabase-edge-secrets-preflight.mjs --function <slug> --json
npm run verify:deploy
```

Use the Edge preflight for each secret-bearing function that is actually enabled
for the release. `verify:deploy` validates Vercel build/browser variables and
the repository/release gates; it does not require Supabase Edge secrets to be
duplicated into the Vercel build environment.
