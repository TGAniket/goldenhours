import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Clock, Navigation, Phone, RefreshCw, Route, SearchX, ShieldAlert } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { useFlow } from '../lib/flow'
import type { HospitalRecommendation, RouteBundle } from '../lib/types'
import { fmtKm, fmtMin, newKey } from '../lib/format'
import { metaFor } from '../lib/emergency'
import { Badge, ErrorBlock, Modal, Notice, Spinner, cx } from '../components/ui'
import GhMap, { toMapRoute, type MapRoute } from '../components/Map'
import HospitalDetails from '../components/HospitalDetails'

function Card({ h, selected, onSelect }: { h: HospitalRecommendation; selected: boolean; onSelect: () => void }) {
  const ok = h.eligibility === 'eligible'; const est = h.travel.source === 'fallback_estimate'
  const present = h.evaluation.required_present.length, req = h.evaluation.required.length
  return (
    <button onClick={onSelect} aria-pressed={selected} className={cx('w-full rounded-xl border-2 p-4 text-left transition-all', selected ? 'border-ink-800 bg-white shadow-lift' : 'border-paper-300 bg-white hover:border-mint-500')}>
      <div className="flex items-start gap-3">
        <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-extrabold', ok ? 'bg-ink-800 text-paper' : 'border-2 border-dashed border-ink-600/50 text-ink-700')}>{ok ? h.rank : '?'}</span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold leading-snug">{h.name}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {ok ? <Badge tone="good">Listed capabilities match</Badge> : <Badge tone="bad" icon={<ShieldAlert size={12} />}>Suitability not confirmed</Badge>}
            {ok && h.evaluation.required_unverified.length > 0 && <Badge tone="warn">Not manually verified</Badge>}
          </div>
          <p className="mt-2 text-xs text-ink-600">{ok ? `${present}/${req} required capabilities listed present` : `${present}/${req} required capabilities confirmed`}{h.warnings.length ? ` · ${h.warnings.length} warning${h.warnings.length > 1 ? 's' : ''}` : ''}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="flex items-center justify-end gap-1 text-xl font-extrabold tabular-nums leading-none"><Clock size={15} aria-hidden className="text-ink-600" />{est ? '≈ ' : ''}{fmtMin(h.travel.duration_min)}</p>
          <p className="mt-1 text-xs font-semibold tabular-nums text-ink-600">{est ? '≈ ' : ''}{fmtKm(h.travel.distance_km)}</p>
          {est && <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-amber2">straight-line est.</p>}
        </div>
      </div>
    </button>
  )
}

export default function Results() {
  const nav = useNavigate(); const qc = useQueryClient()
  const { recommendation: rec, category, location, setJourneyId } = useFlow()
  const [selected, setSelected] = useState<number | null>(rec?.recommendations[0]?.hospital_id ?? rec?.fallback_hospitals[0]?.hospital_id ?? null)
  const [touched, setTouched] = useState(false); const [confirm, setConfirm] = useState(false); const [ack, setAck] = useState(false); const [limits, setLimits] = useState(false)
  const idem = useRef<{ key: string; hid: number } | null>(null)
  const all = useMemo(() => (rec ? [...rec.recommendations, ...rec.fallback_hospitals] : []), [rec])
  const sel = all.find((h) => h.hospital_id === selected) ?? null
  const detailRef = useRef<HTMLDivElement>(null)
  useEffect(() => { setAck(false) }, [selected])

  const preview = useQuery<RouteBundle>({ queryKey: ['preview', selected, location?.latitude, location?.longitude], queryFn: () => api.routePreview({ latitude: location!.latitude, longitude: location!.longitude, hospital_id: selected! }), enabled: !!sel && !!location, staleTime: 120_000, retry: 1 })
  const routes = useMemo<MapRoute[]>(() => (preview.data?.routes.map(toMapRoute).filter(Boolean) as MapRoute[]) ?? [], [preview.data])
  const [routeId, setRouteId] = useState<string | null>(null)
  useEffect(() => { setRouteId(preview.data?.primary_route_id ?? null) }, [preview.data])

  const start = useMutation({
    mutationFn: () => {
      if (!idem.current || idem.current.hid !== sel!.hospital_id) idem.current = { key: newKey(), hid: sel!.hospital_id }  // same key on retry => no duplicate request
      return api.createJourney({ category_code: category!, hospital_id: sel!.hospital_id, latitude: location!.latitude, longitude: location!.longitude, recommendation_id: rec!.recommendation_id }, idem.current.key)
    },
    onSuccess: (j) => { setJourneyId(j.id); qc.setQueryData(['journey', j.id], j); qc.invalidateQueries({ queryKey: ['active-journey'] }); nav('/journey') },
  })
  if (!rec || !location || !category) return <Navigate to={category ? (location ? '/finding' : '/location') : '/emergency'} replace />
  const meta = metaFor(rec.emergency_category.code); const Icon = meta.icon
  const none = rec.eligible_count === 0
  const conflict = start.error instanceof ApiError && start.error.status === 409 ? (start.error.detail as { journey_id?: number } | null) : null
  const hospitals = all.map((h) => ({ id: h.hospital_id, name: h.name, lat: h.latitude, lon: h.longitude, rank: h.eligibility === 'eligible' ? h.rank : undefined, confirmed: h.eligibility === 'eligible' }))
  const pick = (id: number) => { setTouched(true); setSelected(id); setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50) }
  const primary = preview.data?.routes.find((r) => r.id === routeId)

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[500px_1fr]">
      <div className="order-2 min-w-0 px-4 pb-40 pt-5 sm:px-6 lg:order-1 lg:h-[calc(100dvh-4rem)] lg:overflow-y-auto lg:pb-10 scroll-thin">
        <div className="flex items-center justify-between"><Link to="/location" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-ink-700"><ArrowLeft size={16} aria-hidden />Change location</Link><Link to="/emergency" className="inline-flex min-h-[44px] items-center text-sm font-bold text-ink-700 underline underline-offset-4">Change emergency</Link></div>
        <div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-lg bg-ink-800 text-mint-400"><Icon size={22} aria-hidden /></span><div><h1 className="text-2xl font-extrabold leading-tight">{rec.emergency_category.label}</h1><p className="text-sm text-ink-600">{rec.candidate_count} hospitals checked within {rec.search_radius_km} km{rec.radius_expanded ? ' (search widened)' : ''}</p></div></div>

        <div className="mt-4 space-y-3">
          <div className="flex items-start gap-3 rounded-xl bg-sig-soft p-3 text-sm text-sig-dark"><Phone size={17} className="mt-0.5 shrink-0" aria-hidden /><p><strong>{rec.emergency_notice}</strong></p></div>
          {rec.travel_estimate_source !== 'osrm' && <Notice tone="warn" icon={<Route size={18} />} title={rec.travel_estimate_source === 'fallback_estimate' ? 'Travel times are straight-line estimates' : 'Some travel times are estimates'}>Road routing wasn’t available, so distances and times use straight-line approximations and may be wrong. No live traffic is used.</Notice>}
          {all.length === 0 && <Notice tone="bad" icon={<SearchX size={18} />} title="No hospitals in our data near this location">GoldenHour’s dataset currently covers the Raipur area only, and nothing was found within {rec.search_radius_km} km of the point you chose. Check that your location is right, or call <a href="tel:112" className="font-extrabold underline">112</a> now.<div className="mt-2"><Link to="/location" className="font-extrabold underline underline-offset-4">Change location</Link></div></Notice>}
          {none && all.length > 0 && <Notice tone="bad" icon={<SearchX size={18} />} title="No hospital with confirmed capabilities found">None of the {rec.candidate_count} nearby hospitals has the required capabilities listed for this emergency{rec.exclusion_summary.excluded_unknown_required ? ` — ${rec.exclusion_summary.excluded_unknown_required} have unknown capability data` : ''}. That does <strong>not</strong> mean they can’t help. Call 112 or the nearest emergency department. Below are the nearest hospitals, with suitability <strong>not confirmed</strong>.</Notice>}
          {!none && rec.exclusion_summary.excluded_unknown_required > 0 && <p className="text-xs leading-relaxed text-ink-600">{rec.exclusion_summary.excluded_count} other nearby hospitals aren’t listed because their capabilities are unknown or missing in our data — they may still be able to help.</p>}
          <button onClick={() => setLimits((v) => !v)} className="min-h-[36px] text-xs font-bold underline underline-offset-4" aria-expanded={limits}>{limits ? 'Hide' : 'Show'} data limitations</button>
          {limits && <ul className="list-disc space-y-1 rounded-lg border border-paper-300 bg-white p-3 pl-7 text-xs text-ink-700">{rec.data_limitations.map((l) => <li key={l}>{l}</li>)}</ul>}
        </div>

        <div className="mt-5 space-y-6">
          {rec.recommendations.length > 0 && <section aria-labelledby="eligible"><h2 id="eligible" className="eyebrow mb-2">Listed capabilities match · {rec.recommendations.length}</h2><div className="space-y-2.5">{rec.recommendations.map((h) => <Card key={h.hospital_id} h={h} selected={h.hospital_id === selected} onSelect={() => pick(h.hospital_id)} />)}</div></section>}
          {rec.fallback_hospitals.length > 0 && <section aria-labelledby="nc"><h2 id="nc" className="eyebrow mb-2 !text-sig-dark">Suitability not confirmed · {rec.fallback_hospitals.length}</h2><div className="space-y-2.5">{rec.fallback_hospitals.map((h) => <Card key={h.hospital_id} h={h} selected={h.hospital_id === selected} onSelect={() => pick(h.hospital_id)} />)}</div></section>}
        </div>

        <AnimatePresence mode="wait">
          {sel && (
            <motion.div ref={detailRef} key={sel.hospital_id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="panel mt-6 p-4 sm:p-5">
              <p className="eyebrow">Selected hospital</p>
              <h2 className="mt-1 text-xl font-extrabold">{sel.name}</h2>
              <div className="mt-3 rounded-lg bg-paper-100 p-3">
                {preview.isPending && <Spinner label="Loading route options" />}
                {preview.isError && <p className="text-sm text-ink-700">Route options unavailable right now. The estimate above still applies.</p>}
                {preview.data && (
                  <>
                    <p className="flex items-center gap-2 text-sm font-bold"><Route size={16} aria-hidden />{preview.data.source === 'osrm' ? 'Road route (static network, no live traffic)' : 'Straight-line estimate — not a road route'}</p>
                    {preview.data.routes.length > 1 && <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Route options to this hospital">{preview.data.routes.map((r, i) => <button key={r.id} role="radio" aria-checked={r.id === routeId} onClick={() => setRouteId(r.id)} className={cx('min-h-[40px] rounded-lg border px-3 text-sm font-semibold', r.id === routeId ? 'border-ink-800 bg-ink-800 text-paper' : 'border-paper-300 bg-white')}>{r.is_primary ? 'Fastest' : `Alt ${i}`} · {fmtMin(r.duration_min)} · {fmtKm(r.distance_km)}</button>)}</div>}
                    {preview.data.warnings.map((w) => <p key={w} className="mt-2 text-xs leading-relaxed text-ink-600">{w}</p>)}
                  </>
                )}
              </div>
              <div className="mt-4"><HospitalDetails h={sel} /></div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="sticky top-16 z-[900] order-1 h-[36vh] min-h-[240px] border-b border-paper-300 lg:order-2 lg:h-[calc(100dvh-4rem)] lg:border-b-0 lg:border-l">
        <GhMap className="h-full w-full" patient={{ lat: location.latitude, lon: location.longitude }} hospitals={hospitals} selectedId={selected} onSelect={pick} routes={routes} activeRouteId={routeId} fitToken={touched ? `${selected}-${preview.data?.computed_at ?? ''}` : `all-${rec.recommendation_id}`} fitPoints={touched ? undefined : [[location.latitude, location.longitude], ...(rec.recommendations.length ? rec.recommendations : rec.fallback_hospitals).slice(0, 6).map((h) => [h.latitude, h.longitude] as [number, number])]} label="Map of nearby hospitals and your location" />
        {primary && sel && <div className="pointer-events-none absolute left-14 top-3 z-[1000] rounded-lg bg-white/95 px-3 py-2 text-xs shadow-lift"><p className="font-extrabold">{sel.name}</p><p className="tabular-nums text-ink-700">{preview.data?.source === 'fallback_estimate' ? '≈ ' : ''}{fmtMin(primary.duration_min)} · {preview.data?.source === 'fallback_estimate' ? '≈ ' : ''}{fmtKm(primary.distance_km)}</p></div>}
      </div>

      {sel && (
        <div className="fixed inset-x-0 bottom-0 z-[1000] border-t border-paper-300 bg-paper/97 backdrop-blur lg:left-0 lg:right-auto lg:w-[500px]" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold">{sel.name}</p><p className="text-xs text-ink-600">{sel.eligibility === 'eligible' ? 'Listed capabilities match' : 'Suitability not confirmed'}</p></div>
            <button onClick={() => setConfirm(true)} className="btn-sig min-h-[52px] shrink-0 px-5">Send request <ArrowRight size={18} aria-hidden /></button>
          </div>
        </div>
      )}

      <Modal open={confirm && !!sel} onClose={() => { if (!start.isPending) { setConfirm(false); start.reset() } }} title="Send a coordination request?">
        {sel && (
          <div className="space-y-4">
            <div className="rounded-lg bg-paper-100 p-3"><p className="text-xs font-bold uppercase tracking-wide text-ink-600">Destination</p><p className="font-extrabold">{sel.name}</p><p className="text-sm text-ink-700">{rec.emergency_category.label} · {sel.travel.source === 'fallback_estimate' ? '≈ ' : ''}{fmtMin(sel.travel.duration_min)} · {sel.travel.source === 'fallback_estimate' ? '≈ ' : ''}{fmtKm(sel.travel.distance_km)}</p></div>
            <div><p className="text-sm font-extrabold">The hospital will see</p><ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-700"><li>Emergency type: {rec.emergency_category.label}</li><li>The location you shared ({location.latitude.toFixed(4)}, {location.longitude.toFixed(4)})</li></ul></div>
            <Notice tone="info" icon={<ShieldAlert size={18} />} title="What this is — and isn’t">This is a <strong>coordination request</strong> in a prototype. It does <strong>not</strong> dispatch an ambulance, reserve a bed or guarantee admission, and hospital responses in this demo are simulated. If life-threatening, call 112.</Notice>
            {sel.eligibility !== 'eligible' && <label className="flex min-h-[44px] items-start gap-3 rounded-lg border border-sig/30 bg-sig-soft p-3 text-sm font-semibold text-sig-dark"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[#A53424]" checked={ack} onChange={(e) => setAck(e.target.checked)} />I understand this hospital’s suitability for this emergency is not confirmed.</label>}
            {start.isError && (conflict?.journey_id ? (
              <Notice tone="warn" title="You already have an active request"><p>{(start.error as ApiError).message}</p><button className="btn-primary mt-2 min-h-[40px]" onClick={() => { setJourneyId(conflict.journey_id!); nav('/journey') }}>Open active journey</button></Notice>
            ) : <ErrorBlock error={start.error} title="Couldn’t send the request" onRetry={() => start.mutate()} />)}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button className="btn-ghost" disabled={start.isPending} onClick={() => { setConfirm(false); start.reset() }}>Cancel</button>
              <button className="btn-sig" disabled={start.isPending || (sel.eligibility !== 'eligible' && !ack)} onClick={() => start.mutate()}>{start.isPending ? <><RefreshCw size={16} className="animate-spin" aria-hidden />Sending…</> : <><Navigation size={16} aria-hidden />Send request & start journey</>}</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
