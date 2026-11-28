import { useQuery } from '@tanstack/react-query'
import { BadgeCheck, CircleHelp, CircleSlash, ExternalLink, FlaskConical, Globe, Phone, ShieldAlert } from 'lucide-react'
import { api } from '../lib/api'
import type { CapabilityDetail, HospitalRecommendation, ResourceInfo } from '../lib/types'
import { fmtAgo } from '../lib/format'
import { Badge, Notice, Spinner, VerificationBadge } from './ui'

export function capBadge(c: Pick<CapabilityDetail, 'status' | 'verified'>) {
  if (c.status === 'present') return c.verified ? <Badge tone="good" icon={<BadgeCheck size={12} />}>Verified present</Badge> : <Badge tone="good" icon={<BadgeCheck size={12} />} title="A source lists this; not manually verified">Listed present · unverified</Badge>
  if (c.status === 'missing') return <Badge tone="bad" icon={<CircleSlash size={12} />}>Listed missing</Badge>
  return <Badge tone="neutral" icon={<CircleHelp size={12} />} title="No evidence either way. Treated as not confirmed.">Unknown</Badge>
}
function Evidence({ text }: { text: string }) {
  const m = text.match(/https?:\/\/[^\s)]+/)
  return (
    <details className="mt-1 text-xs text-ink-700">
      <summary className="cursor-pointer select-none font-semibold text-ink-600">Evidence</summary>
      <p className="mt-1 leading-relaxed">{text}</p>
      {m && <a href={m[0]} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex items-center gap-1 font-bold underline underline-offset-2">Open cited page <ExternalLink size={11} aria-hidden /></a>}
    </details>
  )
}
function resourceBadge(r: ResourceInfo) {
  if (r.status === 'unknown') return <Badge>No information</Badge>
  return <Badge tone="warn" icon={<FlaskConical size={12} />}>{r.simulated ? 'Simulated' : r.status}{r.status.includes('stale') ? ' · stale' : ''}</Badge>
}

export default function HospitalDetails({ h, showBreakdown = true }: { h: HospitalRecommendation; showBreakdown?: boolean }) {
  const d = useQuery({ queryKey: ['hospital', h.hospital_id], queryFn: () => api.hospital(h.hospital_id), staleTime: 300_000 })
  const missingReq = [...h.evaluation.required_unknown, ...h.evaluation.required_missing]
  return (
    <div className="space-y-5">
      {h.eligibility === 'not_confirmed' && (
        <Notice tone="bad" icon={<ShieldAlert size={18} />} title="Suitability not confirmed">
          No required capability is confirmed for this emergency at this hospital{missingReq.length ? ` (${missingReq.length} required item${missingReq.length > 1 ? 's' : ''} unknown or missing)` : ''}. It is shown only because nothing better could be confirmed nearby. Call the hospital before travelling if you can.
        </Notice>
      )}
      {h.warnings.length > 0 && <Notice title="Warnings"><ul className="list-disc space-y-1 pl-4">{h.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}

      <section aria-labelledby={`why-${h.hospital_id}`}>
        <h3 id={`why-${h.hospital_id}`} className="text-sm font-extrabold">Why this hospital</h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-700">{h.evaluation.explanation}</p>
        {h.reasons.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-700">{h.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      </section>

      <section aria-labelledby={`caps-${h.hospital_id}`}>
        <h3 id={`caps-${h.hospital_id}`} className="text-sm font-extrabold">Capabilities for this emergency</h3>
        <ul className="mt-2 divide-y divide-paper-200 rounded-lg border border-paper-300 bg-white">
          {h.evaluation.details.map((c) => (
            <li key={c.code} className="p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">{c.label} <span className="ml-1 text-xs font-semibold uppercase tracking-wide text-ink-600/70">{c.role}</span></p>{capBadge(c)}</div>
              {c.evidence ? <Evidence text={c.evidence} /> : <p className="mt-1 text-xs text-ink-600">No evidence on file.</p>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-ink-600">Capabilities come from listings and a few official pages. “Listed present” does not mean available right now.</p>
      </section>

      <section aria-labelledby={`res-${h.hospital_id}`}>
        <h3 id={`res-${h.hospital_id}`} className="text-sm font-extrabold">Resource availability</h3>
        {h.resources.length === 0 ? <p className="mt-1 text-sm text-ink-700">No availability information. This hospital’s current capacity is unknown.</p> : (
          <ul className="mt-2 divide-y divide-paper-200 rounded-lg border border-paper-300 bg-white">{h.resources.map((r) => <li key={r.resource_code} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span className="font-semibold">{r.label}{r.available != null && <span className="ml-2 tabular-nums text-ink-700">{r.available}{r.total != null ? ` / ${r.total}` : ''}</span>}</span>{resourceBadge(r)}</li>)}</ul>
        )}
      </section>

      <section aria-labelledby={`info-${h.hospital_id}`}>
        <h3 id={`info-${h.hospital_id}`} className="text-sm font-extrabold">Hospital information</h3>
        <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[110px_1fr]">
          <dt className="text-ink-600">Address</dt><dd>{h.address ?? <span className="text-ink-600">Not available</span>}</dd>
          <dt className="text-ink-600">Phone</dt><dd>{h.phone ? <a className="inline-flex items-center gap-1 font-bold underline" href={`tel:${h.phone.replace(/\s/g, '')}`}><Phone size={13} aria-hidden />{h.phone}</a> : <span className="text-ink-600">Not available</span>}</dd>
          <dt className="text-ink-600">Website</dt><dd>{d.isPending ? <Spinner label="" /> : d.data?.website ? <a className="inline-flex items-center gap-1 break-all font-bold underline" href={d.data.website} target="_blank" rel="noreferrer noopener"><Globe size={13} aria-hidden />{d.data.website.replace(/^https?:\/\//, '')}</a> : <span className="text-ink-600">Not available</span>}</dd>
          <dt className="text-ink-600">Record</dt><dd className="flex flex-wrap items-center gap-2"><VerificationBadge status={h.verification_status} />{d.data?.data_flags?.includes('coordinates_unverified') && <Badge tone="warn">Coordinates unverified</Badge>}</dd>
          <dt className="text-ink-600">Data age</dt><dd>{h.data_collected_at ? `Collected ${fmtAgo(h.data_collected_at)}${h.data_age_days != null ? ` (${h.data_age_days} d)` : ''}` : 'Collection date unknown'}</dd>
          <dt className="text-ink-600">Location</dt><dd className="tabular-nums">{h.latitude.toFixed(5)}, {h.longitude.toFixed(5)}</dd>
        </dl>
      </section>

      {showBreakdown && h.score != null && (
        <details className="rounded-lg border border-paper-300 bg-white p-3 text-sm">
          <summary className="cursor-pointer select-none font-bold">How the ranking score was calculated</summary>
          <p className="mt-2 text-xs leading-relaxed text-ink-600">A prototype ordering score ({h.score}/100) used only to sort hospitals that already meet the listed requirements. It is <strong>not</strong> a medical confidence score and does not predict treatment or admission.</p>
          <ul className="mt-2 space-y-1.5">{h.score_breakdown.map((s) => <li key={s.name} className="flex items-start justify-between gap-3 text-xs"><span className="text-ink-700">{s.detail}</span><span className="shrink-0 font-bold tabular-nums">{s.points}/{s.max_points}</span></li>)}</ul>
        </details>
      )}
    </div>
  )
}
