# GoldenHour frontend
React 19 + Vite + TypeScript + Tailwind 3 + React Router + TanStack Query + Framer Motion + React Leaflet + Lucide.

```
cp .env.example .env.local     # set VITE_API_BASE_URL to your backend
npm install
npm run dev                    # http://localhost:5173
npm run build                  # type-check + production build to dist/
```

## Structure
- `src/lib/api.ts` single typed API client (token refresh single-flight, error normalisation, `Idempotency-Key` for journeys)
- `src/lib/auth.tsx` auth context (guest for patients, email login for staff); tokens in `sessionStorage`
- `src/lib/flow.tsx` patient flow state (emergency, location, recommendation, journey id), persisted per tab
- `src/lib/live.ts` WebSocket with honest polling fallback (`live` only while the socket is open)
- `src/pages/*` Landing, Emergency, Location, Finding, Results, Journey, StaffLogin, `staff/Dashboard`
- `src/components/*` Map (GeoJSON `[lon,lat]` converted to Leaflet `[lat,lon]`), HospitalDetails, ui primitives

## Routes
`/` landing · `/emergency` · `/location` · `/finding` (calls `POST /matching/recommendations`) · `/results` · `/journey` · `/staff/login` · `/staff`

## Deploy (Vercel)
Set `VITE_API_BASE_URL` to the public backend URL (https). `vercel.json` rewrites all paths to `index.html`.
The backend's `CORS_ORIGINS` must include the frontend origin; WebSockets use `wss://` automatically for https backends.
Map tiles use the public OpenStreetMap tile server (fine for demos; use a tile provider for production traffic).
