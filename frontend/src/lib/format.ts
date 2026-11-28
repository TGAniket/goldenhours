import type { RequestStatus } from './types'

export const fmtMin = (m: number) => (m < 1 ? '<1 min' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`)
export const fmtKm = (k: number) => (k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(k < 10 ? 1 : 0)} km`)
export function fmtAgo(iso: string | null | undefined): string {
  if (!iso) return 'unknown'
  const d = (Date.now() - new Date(iso.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z').getTime()) / 1000
  if (d < 45) return 'just now'
  if (d < 3600) return `${Math.round(d / 60)} min ago`
  if (d < 86400) return `${Math.round(d / 3600)} h ago`
  return `${Math.round(d / 86400)} d ago`
}
export const fmtTime = (iso: string) => new Date(iso.endsWith('Z') || /[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z').toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export const CAPABILITIES: Array<{ code: string; label: string }> = [
  { code: 'emergency_24x7', label: '24x7 emergency department' }, { code: 'icu_bed', label: 'ICU beds' }, { code: 'cath_lab', label: 'Cardiac cath lab' },
  { code: 'ct_scan', label: 'CT scan' }, { code: 'stroke_unit', label: 'Stroke unit' }, { code: 'neurologist', label: 'Neurologist' },
  { code: 'neuro_specialist', label: 'Neuro specialist' }, { code: 'operating_theatre', label: 'Operating theatre' }, { code: 'blood_bank', label: 'Blood bank' },
  { code: 'trauma_unit', label: 'Trauma unit' }, { code: 'ventilator', label: 'Ventilators' }, { code: 'oxygen', label: 'Oxygen supply' },
  { code: 'burn_unit', label: 'Burn unit' }, { code: 'nicu', label: 'NICU' },
]
export const capLabel = (code: string) => CAPABILITIES.find((c) => c.code === code)?.label ?? code.replace(/_/g, ' ')
export const RESOURCE_CODES: Array<{ code: string; label: string; countable: boolean }> = [
  { code: 'icu_bed', label: 'ICU beds', countable: true }, { code: 'ventilator', label: 'Ventilators', countable: true }, { code: 'nicu', label: 'NICU beds', countable: true },
  { code: 'ot', label: 'Operating theatres', countable: true }, { code: 'emergency_bed', label: 'Emergency beds', countable: true }, { code: 'blood_bank', label: 'Blood units (listing)', countable: true },
]

export const VERIFICATION: Record<string, { label: string; tone: 'warn' | 'neutral' | 'good' }> = {
  imported_unverified: { label: 'Imported · unverified', tone: 'warn' },
  needs_review: { label: 'Needs review', tone: 'warn' },
  manually_verified: { label: 'Manually verified', tone: 'good' },
}

export const STATUS: Record<RequestStatus, { label: string; patient: string; tone: 'wait' | 'good' | 'bad' | 'go' | 'done' }> = {
  pending: { label: 'Requested', patient: 'Waiting for the hospital to respond', tone: 'wait' },
  accepted: { label: 'Accepted', patient: 'The hospital accepted your coordination request', tone: 'good' },
  preparing: { label: 'Preparing', patient: 'The hospital marked itself as preparing', tone: 'good' },
  en_route: { label: 'En route', patient: 'Marked as en route', tone: 'go' },
  arrived: { label: 'Arrived', patient: 'Marked as arrived', tone: 'go' },
  completed: { label: 'Completed', patient: 'This request is completed', tone: 'done' },
  declined: { label: 'Declined', patient: 'The hospital declined your request', tone: 'bad' },
  cancelled: { label: 'Cancelled', patient: 'This request was cancelled', tone: 'done' },
}
export const STEPS: RequestStatus[] = ['pending', 'accepted', 'preparing', 'en_route', 'arrived', 'completed']
// Mirrors backend REQUEST_TRANSITIONS so the dashboard only offers valid moves.
export const NEXT: Record<RequestStatus, RequestStatus[]> = {
  pending: ['accepted', 'declined', 'cancelled'], accepted: ['preparing', 'en_route', 'arrived', 'completed', 'cancelled'],
  preparing: ['en_route', 'arrived', 'completed', 'cancelled'], en_route: ['arrived', 'completed', 'cancelled'], arrived: ['completed'],
  declined: [], completed: [], cancelled: [],
}
export const ACTIVE: RequestStatus[] = ['pending', 'accepted', 'preparing', 'en_route', 'arrived']
export const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`)
export function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371, rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1])
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
