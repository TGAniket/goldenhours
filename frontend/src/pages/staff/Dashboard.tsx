import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, BellRing, CheckCircle2, Clock, FlaskConical, Footprints, Inbox, ListChecks, MapPin, Save, X, XCircle } from 'lucide-react'
import { api, ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useLive } from '../../lib/live'
import type { CapStatus, HospitalDetail, RequestOut, RequestStatus } from '../../lib/types'
import { ACTIVE, CAPABILITIES, NEXT, RESOURCE_CODES, STATUS, fmtAgo, fmtKm, fmtMin, haversineKm } from '../../lib/format'
import { metaFor } from '../../lib/emergency'
import { Badge, ErrorBlock, LiveBadge, Modal, Notice, Spinner, VerificationBadge, cx } from '../../components/ui'
import { StaffTopbar } from '../../components/Layout'
import GhMap, { toMapRoute } from '../../components/Map'
import { capBadge } from '../../components/HospitalDetails'

type Tab = 'requests' | 'capabilities'
const toneOf = (s: RequestStatus) => ({ wait: 'warn', good: 'good', go: 'info', bad: 'bad', done: 'neutral' } as const)[STATUS[s].tone]

export default function StaffDashboard() {
  const { isStaff, authed } = useAuth(); const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('requests'); const [selId, setSelId] = useState<number | null>(null)
  const [toast, setToast] = useState<string | null>(null); const [fresh, setFresh] = useState<Set<number>>(new Set())
  const hosp = useQuery({ queryKey: ['staff-hospital'], queryFn: api.staffHospital, enabled: isStaff, retry: false })
  const reqs = useQuery({ queryKey: ['staff-requests'], queryFn: () => api.staffRequests(), enabled: isStaff, refetchOnWindowFocus: true })
  const onEvent = useCallback((m: Record<string, unknown>) => {
    void qc.invalidateQueries({ queryKey: ['staff-requests'] }); void qc.invalidateQueries({ queryKey: ['staff-journey'] })
    if (m.event === 'request.created') {
      const id = Number(m.id ?? m.request_id); if (id) setFresh((s) => new Set(s).add(id))
      setToast(`New request #${id} · ${String(m.category_code ?? '').replace(/_/g, ' ')}`)
    } else if (m.event === 'request.destination_changed') setToast('A patient chose a different hospital')
    else if (m.event === 'journey.departed') setToast(`Patient marked on the way (request #${String(m.request_id)})`)
  }, [qc])
  const live = useLive(hosp.data ? `/ws/hospitals/${hosp.data.id}` : null, onEvent, () => { void reqs.refetch() }, 6000)
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t) }, [toast])

  const groups = useMemo(() => {
    const all = reqs.data ?? []
    return { incoming: all.filter((r) => r.status === 'pending'), active: all.filter((r) => ACTIVE.includes(r.status) && r.status !== 'pending'), closed: all.filter((r) => !ACTIVE.includes(r.status)) }
  }, [reqs.data])
  const selected = reqs.data?.find((r) => r.id === selId) ?? null

  if (!authed || !isStaff) return <Navigate to="/staff/login" replace />
  if (hosp.isError) return (
    <div className="min-h-[100dvh] bg-paper"><StaffTopbar /><div className="mx-auto max-w-lg px-4 py-12"><ErrorBlock error={hosp.error} title="Couldn’t load your hospital" onRetry={() => hosp.refetch()} /></div></div>
  )
  const h = hosp.data
  return (
    <div className="min-h-[100dvh] bg-paper-100">
      <StaffTopbar hospital={h?.name.split(' (')[0]} />
      <div className="mx-auto grid max-w-[1500px] gap-5 px-4 py-5 sm:px-6 xl:grid-cols-[300px_1fr]">
        <aside className="space-y-4 xl:sticky xl:top-5 xl:self-start" aria-label="Hospital">
          <div className="panel p-4">
            {!h ? <Spinner /> : (<>
              <p className="eyebrow">Your hospital</p><h1 className="mt-1 text-lg font-extrabold leading-snug">{h.name}</h1>
              <p className="mt-1 text-sm text-ink-700">{h.address ?? 'Address not on file'}</p>
              <div className="mt-3 flex flex-wrap gap-1.5"><VerificationBadge status={h.verification_status} /></div>
              <div className="mt-3"><LiveBadge state={live} /></div>
            </>)}
          </div>
          <dl className="grid grid-cols-3 gap-2 xl:grid-cols-1">
            {([['Pending', groups.incoming.length, Inbox, 'text-amber2'], ['In progress', groups.active.length, Activity, 'text-mint-700'], ['Closed', groups.closed.length, ListChecks, 'text-ink-600']] as const).map(([l, n, I, c]) => (
              <div key={l} className="panel flex items-center justify-between gap-2 p-3 xl:p-4"><dt className="flex items-center gap-2 text-sm font-bold"><I size={16} className={c} aria-hidden />{l}</dt><dd className="text-2xl font-extrabold tabular-nums">{n}</dd></div>
            ))}
          </dl>
          <nav className="panel p-1.5" aria-label="Console sections">
            {([['requests', 'Requests', Inbox], ['capabilities', 'Capabilities & resources', ListChecks]] as const).map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} aria-current={tab === k} className={cx('flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-sm font-bold', tab === k ? 'bg-ink-800 text-paper' : 'hover:bg-paper-100')}><I size={16} aria-hidden />{l}</button>)}
          </nav>
        </aside>

        <main className="min-w-0">
          {tab === 'requests' && (
            <>
              {reqs.isError && <div className="mb-4"><ErrorBlock error={reqs.error} onRetry={() => reqs.refetch()} title="Couldn’t load requests" /></div>}
              {reqs.isPending && <Spinner label="Loading requests" />}
              {reqs.data && reqs.data.length === 0 && <Empty live={live} />}
              {reqs.data && reqs.data.length > 0 && (
                <div className="grid gap-4 lg:grid-cols-3">
                  {([['Incoming', groups.incoming, 'Needs a response'], ['In progress', groups.active, 'Accepted, on the way or arrived'], ['Closed', groups.closed, 'Declined, completed or cancelled']] as const).map(([t, list, sub]) => (
                    <section key={t} aria-label={t} className="min-w-0">
                      <div className="mb-2 flex items-baseline justify-between"><h2 className="text-sm font-extrabold">{t} <span className="tabular-nums text-ink-600">· {list.length}</span></h2><p className="text-xs text-ink-600">{sub}</p></div>
                      <ul className="space-y-2">
                        <AnimatePresence initial={false}>{list.map((r) => <RequestCard key={r.id} r={r} h={h} isNew={fresh.has(r.id)} selected={r.id === selId} onClick={() => { setSelId(r.id); setFresh((s) => { const n = new Set(s); n.delete(r.id); return n }) }} />)}</AnimatePresence>
                        {list.length === 0 && <li className="rounded-xl border border-dashed border-paper-300 p-4 text-center text-xs text-ink-600">Nothing here</li>}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
          {tab === 'capabilities' && h && <Capabilities h={h} />}
        </main>
      </div>
      <RequestDrawer r={selected} h={h} onClose={() => setSelId(null)} />
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-20 z-[3000] flex justify-center px-4">
        <AnimatePresence>{toast && <motion.div initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-auto flex items-center gap-2 rounded-xl bg-ink-900 px-4 py-3 text-sm font-bold text-paper shadow-pop"><BellRing size={16} className="text-mint-400" aria-hidden />{toast}</motion.div>}</AnimatePresence>
      </div>
    </div>
  )
}

function Empty({ live }: { live: ReturnType<typeof useLive> }) {
  return (
    <div className="panel grid place-items-center px-6 py-16 text-center">
      <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden><g fill="none" stroke="#9AD7C3">{[28, 46, 64].map((r) => <circle key={r} cx="70" cy="70" r={r} strokeWidth="1.5" />)}<path d="M70 70 L120 38" stroke="#58B99D" strokeWidth="2" strokeLinecap="round" /></g><circle cx="70" cy="70" r="5" fill="#123F3A" /></svg>
      <h2 className="mt-4 text-xl font-extrabold">No coordination requests yet</h2>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-700">New requests for your hospital will appear here. {live === 'live' ? 'This page is connected and updates instantly.' : 'Live connection is unavailable, so this list refreshes every few seconds.'}</p>
    </div>
  )
}

function RequestCard({ r, h, isNew, selected, onClick }: { r: RequestOut; h?: HospitalDetail; isNew: boolean; selected: boolean; onClick: () => void }) {
  const m = metaFor(r.category_code); const I = m.icon
  const km = h ? haversineKm([h.latitude, h.longitude], [r.latitude, r.longitude]) : null
  return (
    <motion.li layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <button onClick={onClick} className={cx('w-full rounded-xl border-2 bg-white p-3.5 text-left transition-colors', selected ? 'border-ink-800' : isNew ? 'border-mint-500' : 'border-paper-300 hover:border-mint-500')}>
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-ink-800 text-mint-400"><I size={20} aria-hidden /></span>
          <div className="min-w-0 flex-1"><p className="truncate font-extrabold capitalize">{r.category_code.replace(/_/g, ' ')}</p><p className="text-xs text-ink-600">Request #{r.id} · {fmtAgo(r.created_at)}</p></div>
          {isNew && <Badge tone="good">New</Badge>}
        </div>
        <div className="mt-2.5 flex items-center justify-between gap-2"><Badge tone={toneOf(r.status)}>{STATUS[r.status].label}</Badge>{km != null && <span className="text-xs font-semibold tabular-nums text-ink-600">≈ {fmtKm(km)} straight-line</span>}</div>
      </button>
    </motion.li>
  )
}

function RequestDrawer({ r, h, onClose }: { r: RequestOut | null; h?: HospitalDetail; onClose: () => void }) {
  return (
    <AnimatePresence>
      {r && (
        <motion.div className="fixed inset-0 z-[2000] flex justify-end bg-ink-950/45" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
          <motion.aside role="dialog" aria-modal="true" aria-label={`Request ${r.id}`} initial={{ x: 60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 60, opacity: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 320 }} className="h-full w-full max-w-xl overflow-y-auto bg-paper shadow-pop scroll-thin">
            <RequestDetail key={r.id} r={r} h={h} onClose={onClose} />
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function RequestDetail({ r, h, onClose }: { r: RequestOut; h?: HospitalDetail; onClose: () => void }) {
  const qc = useQueryClient(); const [note, setNote] = useState(''); const [confirm, setConfirm] = useState<null | RequestStatus>(null)
  const closeRef = useRef<HTMLButtonElement>(null); useEffect(() => { closeRef.current?.focus() }, [])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !confirm) onClose() }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [onClose, confirm])
  const jq = useQuery({ queryKey: ['staff-journey', r.id], queryFn: () => api.staffJourney(r.id), refetchInterval: 15_000 })
  useEffect(() => { if (jq.error instanceof ApiError && jq.error.status === 403) { void qc.invalidateQueries({ queryKey: ['staff-requests'] }); onClose() } }, [jq.error, qc, onClose])  // request was reassigned to another hospital
  const done = (n: RequestOut) => { qc.setQueryData<RequestOut[]>(['staff-requests'], (old) => old?.map((x) => (x.id === n.id ? n : x))); void qc.invalidateQueries({ queryKey: ['staff-journey', r.id] }); setConfirm(null); setNote('') }
  const act = useMutation({ mutationFn: (s: RequestStatus) => (s === 'accepted' || s === 'declined' ? api.staffRespond(r.id, s, note) : api.staffStatus(r.id, s as Exclude<RequestStatus, 'pending' | 'accepted' | 'declined'>, note)), onSuccess: done })
  const next = NEXT[r.status]; const m = metaFor(r.category_code); const I = m.icon
  const j = jq.data; const route = j?.route?.routes.find((x) => x.id === j.route!.primary_route_id) ?? j?.route?.routes[0]
  const live = j?.location_sharing.last_location
  const mapRoute = j?.route?.routes.map(toMapRoute).filter(Boolean) as ReturnType<typeof toMapRoute>[] | undefined
  const label = (s: RequestStatus) => ({ accepted: 'Accept request', declined: 'Decline', preparing: 'Mark preparing', en_route: 'Mark en route', arrived: 'Mark arrived', completed: 'Mark completed', cancelled: 'Cancel', pending: '' })[s]
  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-paper-300 bg-paper px-5 py-4">
        <div className="flex min-w-0 items-center gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-ink-800 text-mint-400"><I size={22} aria-hidden /></span><div className="min-w-0"><h2 className="truncate text-lg font-extrabold capitalize">{r.category_code.replace(/_/g, ' ')}</h2><p className="text-xs text-ink-600">Request #{r.id} · received {fmtAgo(r.created_at)}</p></div></div>
        <button ref={closeRef} onClick={onClose} aria-label="Close request" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-paper-100"><X size={20} /></button>
      </div>
      <div className="space-y-5 p-5">
        <div className="flex flex-wrap items-center gap-2"><Badge tone={toneOf(r.status)}>{STATUS[r.status].label}</Badge>{j?.patient_departed && <Badge tone="info" icon={<Footprints size={12} />}>Patient on the way</Badge>}<Badge tone="warn" icon={<FlaskConical size={12} />}>Demo request</Badge></div>

        {next.length > 0 && (
          <section className="rounded-xl border border-paper-300 bg-white p-4" aria-label="Actions">
            <label className="block text-sm font-bold">Note to patient/record (optional)<input className="field mt-1" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="mt-3 flex flex-wrap gap-2">
              {next.map((s) => s === 'accepted' ? <button key={s} className="btn-primary" disabled={act.isPending} onClick={() => act.mutate(s)}><CheckCircle2 size={16} aria-hidden />{label(s)}</button>
                : s === 'declined' || s === 'cancelled' ? <button key={s} className="btn-ghost !text-sig-dark" disabled={act.isPending} onClick={() => setConfirm(s)}><XCircle size={16} aria-hidden />{label(s)}</button>
                : <button key={s} className="btn-ghost" disabled={act.isPending} onClick={() => act.mutate(s)}>{label(s)}</button>)}
            </div>
            {act.isError && <div className="mt-3"><ErrorBlock error={act.error} title="Update failed" /></div>}
            {r.status === 'pending' && <p className="mt-3 text-xs text-ink-600">Accepting tells the patient you can receive them. It is a coordination signal, not an admission guarantee.</p>}
          </section>
        )}
        {next.length === 0 && <Notice tone="info" icon={<CheckCircle2 size={18} />}>This request is {STATUS[r.status].label.toLowerCase()}. No further actions are available.</Notice>}

        <section aria-label="Patient and journey">
          <h3 className="text-sm font-extrabold">Patient & journey</h3>
          <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[150px_1fr]">
            <dt className="text-ink-600">Request location</dt><dd className="tabular-nums">{r.latitude.toFixed(5)}, {r.longitude.toFixed(5)} <span className="text-xs text-ink-600">(shared by the patient when sending)</span></dd>
            <dt className="text-ink-600">Estimated arrival</dt><dd>{jq.isPending ? <Spinner label="" /> : route ? <span className="tabular-nums font-bold"><Clock size={13} className="mr-1 inline" aria-hidden />{j?.route?.source === 'fallback_estimate' ? '≈ ' : ''}{fmtMin(route.duration_min)} · {fmtKm(route.distance_km)} <span className="text-xs font-normal text-ink-600">{j?.route?.source === 'fallback_estimate' ? '(straight-line estimate)' : '(static road network, no live traffic)'}</span></span> : <span className="text-ink-600">Not available</span>}</dd>
            <dt className="text-ink-600">Live location</dt><dd>{j == null ? '—' : j.location_sharing.consent ? (live ? <>Shared {fmtAgo(j.location_sharing.last_location_at)}</> : 'Consent given — waiting for first position') : 'Patient has not consented to share live location'}</dd>
            {j && j.destination_history.length > 0 && <><dt className="text-ink-600">History</dt><dd>Patient changed destination {j.destination_history.length}×</dd></>}
          </dl>
          {jq.isError && <div className="mt-2"><ErrorBlock error={jq.error} onRetry={() => jq.refetch()} /></div>}
          <div className="mt-3 h-64 overflow-hidden rounded-xl border border-paper-300">
            {h && <GhMap className="h-full w-full" patient={{ lat: r.latitude, lon: r.longitude }} hospitals={[{ id: h.id, name: h.name, lat: h.latitude, lon: h.longitude, confirmed: true }]} selectedId={h.id} routes={(mapRoute ?? []).filter(Boolean) as never[]} live={live ? { lat: live.latitude, lon: live.longitude } : null} fitToken={`${r.id}-${live?.latitude ?? ''}`} fitPoints={[[r.latitude, r.longitude], [h.latitude, h.longitude], ...(live ? [[live.latitude, live.longitude] as [number, number]] : [])]} label="Map of patient and hospital" />}
          </div>
          <p className="mt-1.5 flex items-start gap-1.5 text-xs text-ink-600"><MapPin size={12} className="mt-0.5 shrink-0" aria-hidden />Live position appears only while the patient has opted in to sharing it.</p>
        </section>

        {r.patient_context && Object.keys(r.patient_context).length > 0 && <section><h3 className="text-sm font-extrabold">Patient context</h3><pre className="mt-2 overflow-x-auto rounded-lg bg-white p-3 text-xs ring-1 ring-paper-300">{JSON.stringify(r.patient_context, null, 2)}</pre></section>}

        <section aria-label="History"><h3 className="text-sm font-extrabold">Response history</h3>
          {r.responses.length === 0 ? <p className="mt-1 text-sm text-ink-600">No responses yet.</p> : <ol className="mt-2 space-y-2 border-l-2 border-paper-300 pl-4">{[...r.responses].reverse().map((x) => <li key={x.id} className="text-sm"><p className="font-bold capitalize">{x.decision.replace('_', ' ')}</p>{x.note && <p className="text-ink-700">{x.note}</p>}<p className="text-xs text-ink-600">{fmtAgo(x.created_at)}</p></li>)}</ol>}
        </section>
        <p className="text-xs text-ink-600">{r.notice}</p>
      </div>
      <Modal open={confirm != null} onClose={() => setConfirm(null)} title={confirm === 'declined' ? 'Decline this request?' : 'Cancel this request?'}>
        <p className="text-sm text-ink-700">{confirm === 'declined' ? 'The patient will be told your hospital declined and can choose another hospital.' : 'The request will be closed and the patient notified.'}</p>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button className="btn-ghost" onClick={() => setConfirm(null)}>Go back</button><button className="btn-sig" disabled={act.isPending} onClick={() => confirm && act.mutate(confirm)}>{act.isPending ? 'Working…' : confirm === 'declined' ? 'Decline request' : 'Cancel request'}</button></div>
      </Modal>
    </div>
  )
}

function Capabilities({ h }: { h: HospitalDetail }) {
  const qc = useQueryClient()
  const byCode = useMemo(() => new Map(h.capabilities.map((c) => [c.capability_code, c])), [h.capabilities])
  const resBy = useMemo(() => new Map(h.resources.map((r) => [r.resource_code, r])), [h.resources])
  const refetch = () => qc.invalidateQueries({ queryKey: ['staff-hospital'] })
  return (
    <div className="space-y-6">
      <section className="panel" aria-labelledby="caps-h">
        <div className="border-b border-paper-300 p-4"><h2 id="caps-h" className="text-lg font-extrabold">Capabilities</h2><p className="mt-1 text-sm leading-relaxed text-ink-700">What patients and the matching engine see for your hospital. Add an evidence note whenever you mark a capability present or missing. “Verified” should only be ticked when your team has confirmed it.</p></div>
        <ul className="divide-y divide-paper-200">{CAPABILITIES.map((c) => <CapRow key={c.code} hid={h.id} code={c.code} label={c.label} cur={byCode.get(c.code)} onSaved={refetch} />)}</ul>
      </section>
      <section className="panel" aria-labelledby="res-h">
        <div className="border-b border-paper-300 p-4"><h2 id="res-h" className="flex items-center gap-2 text-lg font-extrabold">Resource availability <Badge tone="warn" icon={<FlaskConical size={12} />}>Simulated</Badge></h2><p className="mt-1 text-sm text-ink-700">Demo numbers only. Patients see them labelled as simulated and they are not real-time capacity.</p></div>
        <ul className="divide-y divide-paper-200">{RESOURCE_CODES.map((c) => <ResRow key={c.code} hid={h.id} code={c.code} label={c.label} cur={resBy.get(c.code)} onSaved={refetch} />)}</ul>
      </section>
    </div>
  )
}
function CapRow({ hid, code, label, cur, onSaved }: { hid: number; code: string; label: string; cur?: HospitalDetail['capabilities'][number]; onSaved: () => void }) {
  const [status, setStatus] = useState<CapStatus>(cur?.status ?? 'unknown'); const [ver, setVer] = useState(cur?.verified ?? false); const [ev, setEv] = useState(cur?.evidence ?? '')
  const dirty = status !== (cur?.status ?? 'unknown') || ver !== (cur?.verified ?? false) || ev !== (cur?.evidence ?? '')
  const need = status !== 'unknown' && !ev.trim()
  const m = useMutation({ mutationFn: () => api.setCapability(hid, { capability_code: code, status, evidence: ev.trim() || null, verified: status === 'unknown' ? false : ver }), onSuccess: onSaved })
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold">{label}</p>{capBadge({ status: cur?.status ?? 'unknown', verified: cur?.verified ?? false })}</div>
      <div className="mt-2 grid gap-2 sm:grid-cols-[150px_1fr]">
        <select aria-label={`${label} status`} className="field" value={status} onChange={(e) => setStatus(e.target.value as CapStatus)}><option value="unknown">Unknown</option><option value="present">Present</option><option value="missing">Missing</option></select>
        <input aria-label={`${label} evidence`} className="field" placeholder={status === 'unknown' ? 'Evidence (not needed for unknown)' : 'Evidence note (required)'} value={ev} onChange={(e) => setEv(e.target.value)} />
      </div>
      {dirty && (<div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[#123F3A]" disabled={status === 'unknown'} checked={ver && status !== 'unknown'} onChange={(e) => setVer(e.target.checked)} />Verified by our team</label>
        <button className="btn-primary min-h-[44px]" disabled={m.isPending || need} onClick={() => m.mutate()}><Save size={15} aria-hidden />{m.isPending ? 'Saving…' : 'Save'}</button>
        {need && <span className="text-xs font-semibold text-amber2">Add an evidence note to save.</span>}
      </div>)}
      {m.isError && <div className="mt-2"><ErrorBlock error={m.error} /></div>}
    </li>
  )
}
function ResRow({ hid, code, label, cur, onSaved }: { hid: number; code: string; label: string; cur?: HospitalDetail['resources'][number]; onSaved: () => void }) {
  const [a, setA] = useState(cur ? String(cur.available) : ''); const [t, setT] = useState(cur?.total != null ? String(cur.total) : '')
  const av = parseInt(a, 10), tt = t === '' ? null : parseInt(t, 10)
  const bad = !Number.isFinite(av) || av < 0 || (tt != null && (!Number.isFinite(tt) || tt < 0))
  const m = useMutation({ mutationFn: () => api.setResource(hid, { resource_code: code, available: av, total: tt }), onSuccess: onSaved })
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div><p className="font-bold">{label}</p><p className="text-xs text-ink-600">{cur ? `Updated ${fmtAgo(cur.updated_at)} · simulated` : 'No value set — shown to patients as no information'}</p></div>
      <div className="flex items-center gap-2"><input aria-label={`${label} available`} className="field !w-20 text-center" inputMode="numeric" placeholder="avail" value={a} onChange={(e) => setA(e.target.value)} /><span aria-hidden>/</span><input aria-label={`${label} total`} className="field !w-20 text-center" inputMode="numeric" placeholder="total" value={t} onChange={(e) => setT(e.target.value)} />
        <button className="btn-ghost min-h-[44px]" disabled={bad || m.isPending} onClick={() => m.mutate()}><Save size={15} aria-hidden />Save</button></div>
      {m.isError && <div className="w-full"><ErrorBlock error={m.error} /></div>}
    </li>
  )
}
