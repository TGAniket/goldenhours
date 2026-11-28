
## Phase 2: matching, routing, journeys
Re-run `alembic upgrade head` and `python -m scripts.seed` (seed updates category rules in place).
Env: `OSRM_BASE_URL` (default public demo server https://router.project-osrm.org), `OSRM_TIMEOUT_S`, `ROUTE_CACHE_TTL_S`, `RESOURCE_STALE_MINUTES`.

Flow: `POST /matching/recommendations` -> `POST /journeys` (with `recommendation_id`, optional `Idempotency-Key`) -> staff respond via `/hospital/requests/...` -> patient `GET /journeys/{id}`, `/journeys/{id}/route`.
Other: `/journeys/active`, `/journeys/{id}/depart|cancel|change-destination|location-consent|location`, `/routes/preview`.

Eligibility = every required capability explicitly `present` (hard filter). Unknown/absent = not confirmed. Scores (0-100, normalised) only order eligible hospitals:
travel time 40 (0 pts at 60 min), required completeness 25, preferred 15, verification 10, resource availability 10 (simulated x0.5, stale x0.3). Weights: `services/ranking.py::ScoringConfig`.
Travel times are static-network estimates (no live traffic/ambulance priority); fallback = straight line x1.35 at 35 km/h, labelled `fallback_estimate`.

## Phase 3: real-sourced dataset
```
python -m scripts.import_dataset                 # build + import data/raw -> DB (idempotent); writes data/processed/*
python -m scripts.apply_capability_evidence      # apply EVIDENCED capabilities from data/capability_evidence.csv
```
See `docs/DATASET.md` for sources, counts, gaps and limitations. Imported hospitals have **all capabilities unknown**.
Docker: `docker compose up --build` (compose `api` service is untested in the build sandbox).
Tests: `cd backend && python -m pytest -q` (61 tests; uses SQLite, fake OSRM via httpx.MockTransport).

## Phase 4: targeted enrichment
```
python -m scripts.import_dataset                  # hospitals + enrichment (idempotent)
python -m scripts.apply_capability_evidence       # data/capability_evidence.csv (28 evidenced rows for 4 hospitals)
python -m scripts.export_dataset                  # DB -> data/processed/hospitals_export.{csv,json}, dataset_summary.json
```
See `docs/ENRICHMENT_REPORT.md`, `docs/DATASET.md`, `docs/TEST_REPORT.md`. All evidenced capabilities are documentary and NOT manually verified.


## Phase 5: integrated frontend (this release)
Layout: `backend/` (FastAPI) · `frontend/` (React app, see `frontend/README.md`) · `qa/` (browser E2E) · `docs/`.

Run locally (two terminals):
```
cd backend && pip install -r requirements.txt
export DATABASE_URL=sqlite:///./dev.db CORS_ORIGINS=http://localhost:5173      # or Postgres via docker compose
alembic upgrade head && python -m scripts.seed && python -m scripts.import_dataset \
  && python -m scripts.apply_capability_evidence && python -m scripts.seed_demo_staff
uvicorn app.main:app --port 8000

cd frontend && cp .env.example .env.local && npm install && npm run dev        # http://localhost:5173
```
Demo hospital-staff logins (created by `seed_demo_staff`, password `staff12345` unless `DEMO_STAFF_PASSWORD` is set; **demo only**):
`staff.ambedkar@`, `staff.care@`, `staff.aiims@`, `staff.narayana@` `goldenhour.demo`. Admin: `admin@goldenhour.demo` / `admin12345` (change via `ADMIN_*` env before seeding anywhere shared).

Backend additions in Phase 5 (additive, tested in `tests/test_staff_dashboard_endpoints.py`): `GET /hospital/me`, `GET /hospital/requests/{id}/journey`.
Environment: backend `.env.example`; frontend `VITE_API_BASE_URL`. See `docs/PHASE5_FRONTEND.md` for status, tests and limitations.
