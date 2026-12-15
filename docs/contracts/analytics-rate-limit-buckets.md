# Analytics ingest rate-limit buckets — audit

Audit of the buckets created by
`20260926011000_harden_analytics_ingest_abuse_controls.sql`, the only
definition of `consume/enforce/prune_analytics_ingest_rate_limit(s)` on
main `2a8c041`. Hardening migration:
`20261212692000_analytics_rate_limit_buckets_hardening.sql` (forward,
#660 flow, stacked on the client-IP trust-boundary migration — see
"Sequence" below). **Limits were not changed**; changing them is an
owner decision.

## Buckets as found

| Scope     | Limit   | Key                                   | Applies to |
|-----------|---------|---------------------------------------|------------|
| `network` | 240/min | client network, /32 IPv4, /64 IPv6    | every non-service caller |
| `user`    | 120/min | `auth.uid()`                          | authenticated (instead of `session`) |
| `session` | 120/min | caller-supplied `session_id` (≤128)   | anonymous |

Fixed 1-minute window anchored at the first request of the window
(`window_started_at <= now - 1 minute` resets to 1). State is one row
per `(scope, bucket_key)` in `private.analytics_ingest_rate_limits`,
incremented by atomic upsert; browser roles have no access.
`service_role` bypasses the limiter entirely (operational events are
service-only). There is no per-event-type bucket: a `page_view` flood
spends the same quota as conversion events.

## Semantics worth knowing

- **Only accepted events count.** Consume runs inside the RPC
  transaction; any later raise (second bucket, session ownership,
  insert failure) rolls the increments back. A user at their limit
  therefore does not burn the shared network bucket with rejected
  events — good for NAT fairness — but rejected floods also never
  escalate into a longer ban; each attempt just costs a transaction.
- **Order is network first, then user/session**, with rollback making
  the pair atomic.
- **Fixed-window burst:** up to 2× the limit can land within seconds
  across a window boundary (240 at the end + 240 at the reset), while
  the sustained average stays at the limit. Accepted for analytics
  write volume; a weighted sliding window would need a previous-window
  counter and is not worth it here unless abuse shows up.
- **Shared-network availability:** the whole NAT/CGNAT egress or IPv6
  /64 household shares 240/min while each user may use 120/min, so two
  heavy users can exhaust the network bucket for everyone behind the
  same egress. Raising `network` (or making it per-user-aware) is an
  owner/product decision, not done here.
- **Session rotation** by anonymous callers is bounded only by the
  network bucket (240/min per network); each rotated session also
  creates a bucket row and an `analytics_sessions` row.
- Authenticated callers get no session bucket: all devices of one user
  share the 120/min user bucket.
- Worst-case accepted payload is bounded by the 8 KiB metadata cap:
  ≈2 MiB/min per network at the limit.

## Gaps fixed by the hardening migration

1. **Rejected-at-limit flood held the bucket row lock.** Every attempt
   past the limit locked the (possibly shared NAT) network row,
   incremented, raised and rolled back, serializing legitimate callers
   behind the flood (500 ms statement timeout on `consume`).
   `consume` now does a lock-free read first and raises before the
   upsert when the committed window is already at the limit; the
   upsert post-check remains authoritative under concurrency.
2. **Prune could not keep up and could time out.** No index on
   `updated_at` (seq scan + sort under a 2 s statement timeout),
   5 000 rows/hour against up to 240 new session rows/min/IP, and 24 h
   retention for state that is meaningless after its 1-minute window.
   Now: `updated_at` index, 1 h retention (also less IP/session-key
   retention), batch 20 000 every 15 minutes.
3. **IPv4-mapped IPv6 collapsed into one bucket.** `::ffff:a.b.c.d`
   aggregated by /64 is `::/64` for every mapped client. Mapped
   addresses are normalized to the embedded IPv4 so they share the
   /32 bucket of the same client arriving as plain IPv4; any masklen
   carried by the header value is stripped via `host()`. (6to4/Teredo
   embeddings are not normalized; residual, low risk behind
   `cf-connecting-ip`.)
4. **Session-ownership probing was unlimited and held locks.** The
   ownership check ran after quota consumption and rolled it back, so
   probing a victim `session_id` cost no quota and briefly locked the
   network/user bucket rows plus the victim session row
   (`FOR UPDATE`). A lock-free pre-check now rejects a foreign session
   before consuming quota; the later `FOR UPDATE` check still closes
   the race, and the error is the same one as before (no new oracle).

## Not fixed here (recorded)

- **Client has no backoff.** `AnalyticsService.trackEvent` logs
  `logger.error` on every rejection, including
  `analytics_rate_limit_exceeded`; a render-loop bug would turn the
  server limit into an RPC + error-log flood from that client. A
  client circuit breaker (suppress tracking ~60 s after a rate-limit
  response, warn once) is a separate lane; the service has no spec
  today, so it should land with one.
- Limits, NAT sharing and the fixed-window burst above: owner
  decisions if real traffic hits them.

## Sequence

Apply **after** the client-IP trust-boundary migration
(`acheg-clientip` renumerado, `20261212687000`): the `enforce`
function restated here is that version (`cf-connecting-ip` only, fail
closed) plus the mapped-IPv6 fix, and it inherits that patch's
precondition — probe that `cf-connecting-ip` reaches PostgREST
`request.headers` in production before apply, or ingestion fails
closed. Renumbered in the lote QA from 20261212687000 to
20261212692000 (87000 is the clientip renumerado this stacks on).
Publish together with or after
`acheg-analytics-abuse.patch`: without it, the pre-existing
`analytics-rpc-authority` guard still expects the
`analytics_rate_limit_exceeded` literal inside `track_analytics_event`
itself (stale since the limiter moved to the private helpers) and
stays red exactly as on main. SQL was not executed against a database
in this lane (no Postgres in the VM); proof is static guards plus
`validate:migrations`.
