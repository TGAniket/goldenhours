import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Ban, Check, Clock, ExternalLink, Footprints, MapPinOff, Phone, Radio, RefreshCw, Route, Share2, ShieldAlert, XCircle } from 'lucide-react'
import { api } from '../lib/api'
import { useFlow } from '../lib/flow'
import { useLive } from '../lib/live'
import type { JourneyOut, MatchingResponse } from '../lib/types'
import { STATUS, STEPS, fmtAgo, fmtKm, fmtMin } from '../lib/format'
import { Badge, ErrorBlock, LiveBadge, Modal, Notice, Spinner, cx } from '../components/ui'
import GhMap, { toMapRoute, type MapRoute } from '../components/Map'
import { metaFor } from '../lib/emergency'

function Stepper({ j }: { j: JourneyOut }) {
  const idx = STEPS.indexOf(j.status)
  const dead = j.status === 'declined' || j.status === 'cancelled'
  return (
    <ol className="space-y-0" aria-label="Request status">
      {STEPS.map((s, i) => {
        const done = !dead && i < idx, cur = !dead && i === idx
        return (
          <li key={s} className="relative flex gap-3 pb-4 last:pb-0" aria-current={cur ? 'step' : undefined}>
            {i < STEPS.length - 1 && <span className={cx('absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-0.5', done ? 'bg-mint-500' : 'bg-paper-300')} />}
            <span className={cx('z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-extrabold', done ? 'bg-mint-500 text-ink-900' : cur ? 'bg-ink-800 text-paper ring-4 ring-mint-500/30' : 'bg-paper-200 text-ink-600')}>{done ? <Check size={14} aria-hidden /> : i + 1}</span>
            <div className="min-w-0 pt-0.5"><p className={cx('text-sm font-bold', !done && !cur && 'text-ink-600/70')}>{STATUS[s].label}{s === 'pending' && ' with hospital'}</p>{cur && <p className="text-xs text-ink-700">{STATUS[s].patient}</p>}</div>
          </li>
        )
      })}
      {dead && <li className="mt-1 rounded-lg bg-sig-soft p-3 text-sm font-bold text-sig-dark" role="status">{STATUS[j.status].patient}</li>}
    </ol>
  )
}

export default function Journey() {
  const nav = useNavigate(); const qc = useQueryClient()
  const { journeyId, setJourneyId, recommendation, reset } = useFlow()
  const [routeId, setRouteId] = useState<string | null>(null)
  const [cancelOpen, setCancelOpen] = useState(false); const [changeOpen, setChangeOpen] = useState(false)
  const [reason, setReason] = useState(''); const [shareErr, setShareErr] = useState<string | null>(null)

  const active = useQuery({ queryKey: ['active-journey'], queryFn: api.activeJourney, enabled: journeyId == null, retry: false })
  useEffect(() => { if (journeyId == null && active.data) setJourneyId(active.data.id) }, [journeyId, active.data, setJourneyId])
  const jq = useQuery({ queryKey: ['journey', journeyId], queryFn: () => api.journey(journeyId!), enabled: journeyId != null, refetchOnWindowFocus: true })
  const j = jq.data
  const live = useLive(j ? `/ws/requests/${j.request_id}` : null, () => { void qc.invalidateQueries({ queryKey: ['journey', journeyId] }) }, () => { void jq.refetch() }, 5000)

  const routes = useMemo<MapRoute[]>(() => (j?.route?.routes.map(toMapRoute).filter(Boolean) as MapRoute[]) ?? [], [j?.route])
  useEffect(() => { setRouteId(j?.route?.primary_route_id ?? null) }, [j?.route?.primary_route_id, j?.hospital.id])
  const cur = j?.route?.routes.find((r) => r.id === routeId) ?? j?.route?.routes[0]
  const est = j?.route?.source === 'fallback_estimate'
  const terminal = j ? !['pending', 'accepted', 'preparing', 'en_route', 'arrived'].includes(j.status) : false

  const setData = (n: JourneyOut) => { qc.setQueryData(['journey', n.id], n); void qc.invalidateQueries({ queryKey: ['active-journey'] }) }
  const depart = useMutation({ mutationFn: () => api.depart(j!.id), onSuccess: setData })
  const cancel = useMutation({ mutationFn: () => api.cancelJourney(j!.id), onSuccess: (n) => { setData(n); setCancelOpen(false) } })
  const refresh = useMutation({ mutationFn: () => api.journeyRoute(j!.id, true), onSuccess: (r) => qc.setQueryData(['journey', j!.id], { ...j!, route: r }) })
  const consent = useMutation({ mutationFn: (g: boolean) => api.setConsent(j!.id, g), onSuccess: setData })

  // Live location: only while consent is granted AND the journey is active. Throttled; stops on unmount.
  const sharing = !!j?.location_sharing.consent && !terminal; const lastPush = useRef(0)
  useEffect(() => {
    if (!sharing || !j || !('geolocation' in navigator)) return
    const id = j.id
    const w = navigator.geolocation.watchPosition(
      (p) => { const now = Date.now(); if (now - lastPush.current < 20_000) return; lastPush.current = now; api.pushLocation(id, p.coords.latitude, p.coords.longitude).then((n) => { setShareErr(null); qc.setQueryData(['journey', id], n) }).catch((e: Error) => setShareErr(e.message)) },
      (e) => setShareErr(e.code === 1 ? 'Location permission denied — sharing paused.' : 'Could not read your location.'), { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 })
    return () => navigator.geolocation.clearWatch(w)
  }, [sharing, j?.id, qc]) // eslint-disable-line react-hooks/exhaustive-deps

  if (journeyId == null && active.isPending) return <div className="grid min-h-[60vh] place-items-center"><Spinner label="Looking for your active request" /></div>
  if (journeyId == null && !active.data) return <div className="mx-auto max-w-md px-4 py-16 text-center"><h1 className="text-2xl font-extrabold">No active request</h1><p className="mt-2 text-ink-700">You don’t have an active hospital request.</p><Link to="/" className="btn-primary mt-5">Back to start</Link></div>
  if (jq.isPending) return <div className="grid min-h-[60vh] place-items-center"><Spinner label="Loading your journey" /></div>
  if (jq.isError && !j) return <div className="mx-auto max-w-lg px-4 py-10"><ErrorBlock error={jq.error} onRetry={() => jq.refetch()} title="Couldn’t load your journey" /></div>
  if (!j) return null

  const h = j.hospital; const Icon = metaFor(j.category_code).icon
  const navUrl = `https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}&travelmode=driving`
  const origin = j.route?.origin
  const liveLoc = j.location_sharing.last_location ? { lat: j.location_sharing.last_location.latitude, lon: j.location_sharing.last_location.longitude } : null

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[480px_1fr]">
      <div className="order-2 min-w-0 px-4 pb-16 pt-5 sm:px-6 lg:order-1 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto scroll-thin">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="eyebrow">Your request</p><LiveBadge state={live} /></div>
        <div className="mt-2 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-ink-800 text-mint-400"><Icon size={22} aria-hidden /></span>
          <div className="min-w-0"><h1 className="text-2xl font-extrabold leading-tight">{h.name}</h1><p className="mt-0.5 text-sm text-ink-700">{h.address ?? 'Address not available'}</p></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5"><Badge tone={STATUS[j.status].tone === 'bad' ? 'bad' : STATUS[j.status].tone === 'good' || STATUS[j.status].tone === 'go' ? 'good' : 'neutral'}>{STATUS[j.status].label}</Badge>{j.patient_departed && <Badge tone="info" icon={<Footprints size={12} />}>You’re on your way</Badge>}</div>

        <div className="mt-4 rounded-xl bg-sig-soft p-3 text-sm text-sig-dark"><p><strong>Coordination request only.</strong> {j.notice}</p></div>
        {j.warnings.length > 0 && <div className="mt-3"><Notice title="Heads up"><ul className="list-disc space-y-1 pl-4">{j.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice></div>}

        {j.status === 'declined' && (
          <div className="mt-4 rounded-xl border-2 border-sig/40 bg-white p-4"><p className="flex items-center gap-2 font-extrabold text-sig-dark"><XCircle size={20} aria-hidden />This hospital declined</p><p className="mt-1 text-sm text-ink-700">Go to a different hospital. Your earlier recommendations are still available. Nothing is switched automatically.</p>
            <button className="btn-primary mt-3 w-full" onClick={() => { setJourneyId(null); qc.removeQueries({ queryKey: ['journey'] }); nav(recommendation ? '/results' : '/location') }}>Choose another hospital</button></div>
        )}

        {j.route && cur && (
          <section className="panel mt-4 p-4" aria-label="Route">
            <div className="flex items-end justify-between gap-3">
              <div><p className="eyebrow">Estimated travel</p><p className="mt-1 flex items-baseline gap-2 text-4xl font-extrabold tabular-nums leading-none"><Clock size={24} className="self-center text-ink-600" aria-hidden />{est ? '≈ ' : ''}{fmtMin(cur.duration_min)}</p><p className="mt-1 text-sm font-semibold text-ink-700 tabular-nums">{est ? '≈ ' : ''}{fmtKm(cur.distance_km)}</p></div>
              <button onClick={() => refresh.mutate()} disabled={refresh.isPending || terminal} className="btn-ghost min-h-[44px] px-3 text-sm"><RefreshCw size={15} className={refresh.isPending ? 'animate-spin' : ''} aria-hidden />Refresh route</button>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-ink-700"><Route size={14} className="mt-0.5 shrink-0" aria-hidden />{est ? 'Straight-line estimate, not a road route. Real travel time will differ.' : 'Road route on a static network. No live traffic; not ambulance-specific.'} Computed {fmtAgo(j.route.computed_at)}.</p>
            {refresh.isError && <p className="mt-2 text-xs font-bold text-sig-dark" role="alert">Couldn’t refresh: {(refresh.error as Error).message}</p>}
            {j.route.routes.length > 1 && <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Alternative roads to the same hospital">{j.route.routes.map((r, i) => <button key={r.id} role="radio" aria-checked={r.id === (routeId ?? j.route!.primary_route_id)} onClick={() => setRouteId(r.id)} className={cx('min-h-[40px] rounded-lg border px-3 text-sm font-semibold', r.id === (routeId ?? j.route!.primary_route_id) ? 'border-ink-800 bg-ink-800 text-paper' : 'border-paper-300 bg-white')}>{r.is_primary ? 'Fastest' : `Alt ${i}`} · {fmtMin(r.duration_min)}</button>)}</div>}
            {j.route.warnings.map((w) => <p key={w} className="mt-2 text-xs text-ink-600">{w}</p>)}
          </section>
        )}

        {!terminal && (
          <div className="mt-4 grid gap-2">
            <a href={navUrl} target="_blank" rel="noreferrer noopener" className="btn-primary min-h-[52px] text-base"><ExternalLink size={18} aria-hidden />Open directions in Google Maps</a>
            <p className="-mt-0.5 text-xs text-ink-600">Opens an external service for turn-by-turn directions. GoldenHour itself provides no live navigation or traffic.</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => depart.mutate()} disabled={j.patient_departed || depart.isPending} className="btn-ghost"><Footprints size={16} aria-hidden />{j.patient_departed ? 'Marked as on your way' : 'I’m on my way'}</button>
              {h.phone ? <a href={`tel:${h.phone.replace(/\s/g, '')}`} className="btn-ghost"><Phone size={16} aria-hidden />Call hospital</a> : <span className="btn-ghost cursor-not-allowed opacity-50" aria-disabled>No phone listed</span>}
            </div>
            {depart.isError && <ErrorBlock error={depart.error} />}
          </div>
        )}

        <section className="panel mt-4 p-4" aria-label="Request status"><p className="eyebrow mb-3">Hospital response</p><Stepper j={j} />
          <p className="mt-3 border-t border-paper-200 pt-3 text-xs text-ink-600">{live === 'live' ? 'Status updates arrive live.' : 'Live connection unavailable — status is checked every few seconds.'} Hospital responses in this prototype are simulated.</p></section>

        {!terminal && (
          <section className="panel mt-4 p-4" aria-label="Location sharing">
            <div className="flex items-start justify-between gap-3">
              <div><p className="flex items-center gap-2 font-extrabold"><Share2 size={17} aria-hidden />Share live location with the hospital</p><p className="mt-1 text-sm leading-relaxed text-ink-700">Off by default. If you turn it on, your position is sent about every 20 seconds to {h.name} until you turn it off or the request ends.</p></div>
              <button role="switch" aria-checked={j.location_sharing.consent} aria-label="Share live location" onClick={() => consent.mutate(!j.location_sharing.consent)} disabled={consent.isPending} className={cx('relative h-8 w-14 shrink-0 rounded-full transition-colors', j.location_sharing.consent ? 'bg-mint-600' : 'bg-paper-300')}><span className={cx('absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all', j.location_sharing.consent ? 'left-7' : 'left-1')} /></button>
            </div>
            {j.location_sharing.consent && <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-ink-700"><Radio size={13} aria-hidden />{j.location_sharing.last_location_at ? `Last shared ${fmtAgo(j.location_sharing.last_location_at)}` : 'Waiting for your first position…'}</p>}
            {shareErr && <p className="mt-2 flex items-center gap-1.5 text-xs font-bold text-sig-dark" role="alert"><MapPinOff size={13} aria-hidden />{shareErr}</p>}
            {consent.isError && <div className="mt-2"><ErrorBlock error={consent.error} /></div>}
          </section>
        )}

        {j.destination_history.length > 0 && <section className="panel mt-4 p-4"><p className="eyebrow mb-2">Destination changes</p><ul className="space-y-1.5 text-sm text-ink-700">{j.destination_history.map((d, i) => <li key={i}>Changed by you {fmtAgo(String(d.at))}{d.reason ? ` — “${String(d.reason)}”` : ''}</li>)}</ul></section>}

        {!terminal && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={() => setChangeOpen(true)} disabled={j.status === 'arrived'} className="btn-ghost"><ArrowRightLeft size={16} aria-hidden />Change hospital</button>
            <button onClick={() => setCancelOpen(true)} className="btn-ghost !text-sig-dark"><Ban size={16} aria-hidden />Cancel request</button>
          </div>
        )}
        {terminal && j.status !== 'declined' && <div className="mt-4"><button className="btn-primary w-full" onClick={() => { reset(); nav('/') }}>Start a new search</button></div>}
      </div>

      <div className="sticky top-16 z-[900] order-1 h-[38vh] min-h-[250px] border-b border-paper-300 lg:order-2 lg:h-[calc(100dvh-4rem)] lg:border-b-0 lg:border-l">
        <GhMap className="h-full w-full" patient={origin ? { lat: origin.latitude, lon: origin.longitude } : null} hospitals={[{ id: h.id, name: h.name, lat: h.latitude, lon: h.longitude, confirmed: true }]} selectedId={h.id} routes={routes} activeRouteId={routeId} live={liveLoc} fitToken={`${j.id}-${h.id}-${j.route?.computed_at ?? ''}`} label="Map showing your route to the selected hospital" />
        {est && <div className="pointer-events-none absolute left-14 top-3 z-[1000] rounded-lg bg-amber2-soft px-3 py-2 text-xs font-bold text-amber2 shadow-lift">Dashed line = straight-line estimate, not a road</div>}
      </div>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this request?">
        <p className="text-sm leading-relaxed text-ink-700">The hospital will be told the request is cancelled. This doesn’t affect any care you receive. If you still need help, call 112.</p>
        {cancel.isError && <div className="mt-3"><ErrorBlock error={cancel.error} /></div>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button className="btn-ghost" onClick={() => setCancelOpen(false)}>Keep request</button><button className="btn-sig" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{cancel.isPending ? 'Cancelling…' : 'Cancel request'}</button></div>
      </Modal>
      {changeOpen && <ChangeModal j={j} rec={recommendation} reason={reason} setReason={setReason} onClose={() => setChangeOpen(false)} onDone={(n) => { setData(n); setChangeOpen(false); setReason('') }} />}
    </div>
  )
}

function ChangeModal({ j, rec, reason, setReason, onClose, onDone }: { j: JourneyOut; rec: MatchingResponse | null; reason: string; setReason: (s: string) => void; onClose: () => void; onDone: (j: JourneyOut) => void }) {
  const origin = j.route?.origin
  const usable = rec && rec.emergency_category.code === j.category_code ? rec : null
  const fresh = useQuery({ queryKey: ['change-recs', j.id], queryFn: () => api.recommend({ latitude: origin!.latitude, longitude: origin!.longitude, category_code: j.category_code }), enabled: !usable && !!origin, staleTime: 60_000 })
  const data = usable ?? fresh.data
  const list = data ? [...data.recommendations, ...data.fallback_hospitals].filter((x) => x.hospital_id !== j.hospital.id) : []
  const [pick, setPick] = useState<number | null>(null)
  const change = useMutation({ mutationFn: () => api.changeDestination(j.id, { hospital_id: pick!, reason: reason.trim() || undefined, recommendation_id: data?.recommendation_id }), onSuccess: onDone })
  const chosen = list.find((x) => x.hospital_id === pick)
  return (
    <Modal open onClose={onClose} title="Change hospital" wide>
      <Notice tone="info" icon={<ShieldAlert size={18} />}>Your destination only changes if you confirm below. The new hospital will receive a fresh request and must respond — the current hospital’s response is not carried over.</Notice>
      <div className="mt-4">
        {!usable && fresh.isPending && <Spinner label="Loading nearby hospitals" />}
        {!usable && fresh.isError && <ErrorBlock error={fresh.error} onRetry={() => fresh.refetch()} />}
        {data && list.length === 0 && <p className="text-sm text-ink-700">No other hospitals to choose from.</p>}
        <ul className="space-y-2" role="radiogroup" aria-label="Alternative hospitals">
          {list.map((x) => (
            <li key={x.hospital_id}><button role="radio" aria-checked={pick === x.hospital_id} onClick={() => setPick(x.hospital_id)} className={cx('flex w-full items-center justify-between gap-3 rounded-xl border-2 p-3 text-left', pick === x.hospital_id ? 'border-ink-800 bg-white' : 'border-paper-300 bg-white hover:border-mint-500')}>
              <span className="min-w-0"><span className="block font-bold leading-snug">{x.name}</span>{x.eligibility === 'eligible' ? <Badge tone="good">Listed capabilities match</Badge> : <Badge tone="bad">Suitability not confirmed</Badge>}</span>
              <span className="shrink-0 text-right text-sm font-bold tabular-nums">{x.travel.source === 'fallback_estimate' ? '≈ ' : ''}{fmtMin(x.travel.duration_min)}<span className="block text-xs font-semibold text-ink-600">{fmtKm(x.travel.distance_km)}</span></span>
            </button></li>
          ))}
        </ul>
      </div>
      {chosen && (
        <div className="mt-4 space-y-3">
          {chosen.eligibility !== 'eligible' && <Notice tone="bad" title="Suitability not confirmed">This hospital’s required capabilities are not confirmed for this emergency.</Notice>}
          <label className="block text-sm font-bold">Reason (optional)<textarea className="field mt-1 min-h-[72px] py-2" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. closer to family" /></label>
        </div>
      )}
      {change.isError && <div className="mt-3"><ErrorBlock error={change.error} title="Couldn’t change hospital" /></div>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button className="btn-ghost" onClick={onClose}>Keep current hospital</button><button className="btn-primary" disabled={!pick || change.isPending} onClick={() => change.mutate()}>{change.isPending ? 'Changing…' : 'Switch to this hospital'}</button></div>
    </Modal>
  )
}
