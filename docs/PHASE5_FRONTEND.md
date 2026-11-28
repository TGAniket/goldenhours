# Phase 5 — integrated frontend: status, tests, limitations

## Implemented
Patient: landing, emergency selection (backend categories, EN/HI reminders), location (GPS / map pin / coordinates, consent copy, error + retry),
matching (real `POST /matching/recommendations`), results (eligible vs "suitability not confirmed", capability evidence, verification, data age, warnings,
reasons, simulated-resource labelling, score breakdown labelled as ordering-only), synced Leaflet map with route preview/alternatives, confirmation modal,
journey (create with Idempotency-Key, status stepper, route + refresh, alternatives, depart, consent-gated live location, explicit destination change, cancel,
declined -> choose another), external Google Maps handoff.
Staff: login, protected dashboard, hospital identity, incoming / in-progress / closed, request drawer with accept / decline / valid status transitions,
journey ETA + consent-gated live location on a map, capability editing (evidence required; verified flag), simulated resource editing.
Realtime: WebSockets (`/ws/requests/{id}`, `/ws/hospitals/{id}`) with polling fallback (5 s patient, 6 s staff); badges state which mode is active.

## APIs integrated
auth: guest, login, register, refresh, me · categories · matching/recommendations · routes/preview · hospitals/{id} · journeys (create, active, get, route[?refresh],
depart, cancel, change-destination, location-consent, location) · hospital/me* · hospital/requests, respond, status, journey* · hospitals/{id}/capabilities|resources (PUT) · WebSockets.
(*new in Phase 5)

## Tests run (this environment)
- Backend: `cd backend && python -m pytest -q` -> **79 passed** (77 existing + 2 new for the staff endpoints).
- Frontend: `npm run build` (tsc + vite) passes.
- Browser E2E (`qa/e2e.mjs`, headless Chromium against the real backend, fresh seeded DB): **32/32 checks passed** — landing -> emergency -> GPS -> matching -> 4 backend
  results for heart attack -> marker/card sync -> confirm -> journey; staff login + route protection + accept in the UI -> patient sees it live; preparing/en-route;
  consent toggle; hospital isolation (other hospital cannot list/respond/read journey; invalid transition 409); explicit destination change; cancel;
  polling fallback (WebSocket forcibly disabled); mobile overflow check; no-hospitals-nearby; GPS permission denied; no console errors.
- Visual QA: screenshots in `docs/screenshots/` were captured from the running app and inspected; issues found and fixed (mobile map ordering, duplicated 112 text,
  map framing, label overlap, Leaflet teardown race).

## Not verified / limitations
- Sandbox had **no internet**: OpenStreetMap tiles could not load, so screenshots show an empty grey basemap (markers/routes render). Check tiles on a connected machine.
- Real OSRM was unreachable, so every route was the labelled straight-line fallback. The OSRM path (road geometry, alternatives) is covered by backend tests and the
  frontend handles `geometry` but was **not exercised against live OSRM** in the browser.
- Not tested: Postgres/PostGIS, Docker, real GPS hardware, Safari/Firefox, screen-reader pass (keyboard focus, labels, reduced-motion are implemented but only lightly checked),
  load, multiple backend instances (WebSocket hub is in-process). Nothing was deployed to Vercel.
- Hindi/English first-aid reminders were written for this prototype (the previous frontend's Hindi was not in the supplied files). They are general, not clinically or
  linguistically reviewed.
- Data: 4 of 135 hospitals have evidence-backed capabilities, none manually verified; all other hospitals are unknown and are never shown as suitable.
- Family alerts / Smart Handoff (P2) were not implemented (no backend support).
- Hospital responses, journeys and resource numbers are demo/simulated. Not an ambulance dispatch.
