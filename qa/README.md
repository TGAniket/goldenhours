# Browser E2E (optional)
Drives the real frontend + real backend in headless Chromium (patient flow, staff dashboard, live WebSocket updates,
polling fallback, destination change, cancel, hospital isolation, mobile overflow, no-hospitals, GPS denied).

Prereqs: backend on :8000 (fresh DB: migrate, seed, import_dataset, apply_capability_evidence, seed_demo_staff) and
frontend on :5173 (`npm run dev`). Then: `cd qa && npm i && npm run e2e`. Screenshots are written to the current folder.
Any local Chrome works instead of @sparticuz/chromium if you swap `executablePath`.
The tile-failure assertion only matters in offline sandboxes; with internet access OpenStreetMap tiles load normally.
