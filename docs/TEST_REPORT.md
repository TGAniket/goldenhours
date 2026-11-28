# Test report (2026-11-28)
Command: `cd backend && python -m pytest -q` → **77 passed, 0 failed** (1 third-party deprecation warning from starlette/httpx).
Environment: SQLite, offline routing fallback by default, OSRM simulated with an OSRM-shaped fake served over `httpx.MockTransport`.

| File | Tests | Covers |
|---|---|---|
| test_api.py | 6 | Health, auth (register/login/guest/refresh rotation), hospital CRUD + RBAC, capabilities/resources (SIMULATED label), request lifecycle, WebSockets |
| test_requirements_eval.py | 5 | All 8 category rule sets, present/missing/unknown evaluation, `ot` alias, conflicting rows → unknown |
| test_routing_candidates.py | 16 | Haversine, bbox + exact-distance filtering, OSRM success/alternatives/matrix, failures (500, timeout, non-JSON, malformed), fallback labelling, per-leg fallback, cache, circuit breaker |
| test_matching.py | 9 | Eligibility-before-ranking, ranking/explanations, radius expansion, no-eligible fallback, stale/simulated resources, scoring factors |
| test_journeys.py | 10 | Select → journey → staff response, route alternatives to same hospital, idempotency, explicit-only destination change, cancel, access control, consent-gated location |
| test_import.py | 1 | OSM pipeline dedupe/idempotency/manual protection (synthetic fixture) |
| test_real_dataset.py | 14 | Real-sourced dataset import counts/idempotency/provenance, nearby discovery, unknown-never-confirmed (8 categories), evidence importer |
| test_enriched_dataset.py | 16 | **New**: evidence CSV integrity, DB state after enrichment, idempotency, verified-capability protection, eligibility set for every category derived from the evidence, oxygen-only-CARE case, Bhilai, OSRM ranking/explanations, journey + staff workflow on evidenced hospital |

## Regression
Phase 1/2 tests unchanged except one assertion in `test_real_dataset.py` that gained the new `skipped_protected_verified` key (an intentional API addition, not masking a failure).
Real issue found & fixed this phase: the capability-evidence importer could overwrite a manually verified capability with weaker data.

## Not tested
Real OSRM service, Postgres/PostGIS, Docker (`api` compose service), load/concurrency, multi-instance WebSockets, any frontend.
