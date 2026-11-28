import type { Category, CapabilityOut, HospitalBase, HospitalDetail, JourneyOut, MatchingResponse, RequestOut, RequestStatus, ResourceOut, RouteBundle, Tokens, UserOut } from './types'

export const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8000').replace(/\/$/, '')
export const WS_BASE = API_BASE.replace(/^http/, 'ws')

// ---- token storage -------------------------------------------------------------------------------------------
// sessionStorage (cleared when the tab closes) rather than localStorage: limits exposure of long-lived refresh tokens
// to other tabs / later sessions. Persists across reloads, so users stay signed in while the tab is open.
const KEY = 'gh.auth.v1'
type Stored = { access: string; refresh: string; role: Tokens['role'] }
const listeners = new Set<() => void>()
export const authStore = {
  get(): Stored | null { try { const s = sessionStorage.getItem(KEY); return s ? (JSON.parse(s) as Stored) : null } catch { return null } },
  set(t: Tokens) { try { sessionStorage.setItem(KEY, JSON.stringify({ access: t.access_token, refresh: t.refresh_token, role: t.role })) } catch { /* storage blocked */ } listeners.forEach((l) => l()) },
  clear() { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } listeners.forEach((l) => l()) },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
}

// ---- errors ----------------------------------------------------------------------------------------------------
export class ApiError extends Error {
  status: number; detail: unknown; network: boolean
  constructor(message: string, status: number, detail: unknown = null, network = false) { super(message); this.status = status; this.detail = detail; this.network = network }
}
function messageFrom(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => (d as { msg?: string }).msg ?? '').filter(Boolean).join('; ') || fallback
  if (detail && typeof detail === 'object' && 'message' in detail) return String((detail as { message: unknown }).message)
  return fallback
}

// ---- core request with single-flight refresh --------------------------------------------------------------------
let refreshing: Promise<boolean> | null = null
async function refreshTokens(): Promise<boolean> {
  const cur = authStore.get()
  if (!cur) return false
  refreshing ??= (async () => {
    try {
      const r = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: cur.refresh }) })
      if (!r.ok) { authStore.clear(); window.dispatchEvent(new Event('gh:auth-expired')); return false }
      authStore.set((await r.json()) as Tokens)
      return true
    } catch { return false } finally { setTimeout(() => { refreshing = null }, 0) }
  })()
  return refreshing
}

interface Opts { method?: string; body?: unknown; auth?: boolean; headers?: Record<string, string>; signal?: AbortSignal }
export async function request<T>(path: string, o: Opts = {}): Promise<T> {
  const { method = 'GET', body, auth = true, headers = {}, signal } = o
  const doFetch = async () => {
    const h: Record<string, string> = { ...headers }
    if (body !== undefined) h['content-type'] = 'application/json'
    const tok = authStore.get()
    if (auth && tok) h.authorization = `Bearer ${tok.access}`
    try {
      return await fetch(`${API_BASE}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), signal })
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      throw new ApiError('Cannot reach the GoldenHour server. Check your connection and try again.', 0, null, true)
    }
  }
  let res = await doFetch()
  if (res.status === 401 && auth && authStore.get() && (await refreshTokens())) res = await doFetch()
  if (res.status === 204) return undefined as T
  let data: unknown = null
  try { data = await res.json() } catch { /* empty / non-json */ }
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail ?? null
    throw new ApiError(messageFrom(detail, `Request failed (${res.status})`), res.status, detail)
  }
  return data as T
}

// ---- endpoints ---------------------------------------------------------------------------------------------------
export const api = {
  health: () => request<{ status: string; database: string }>('/health', { auth: false }),
  categories: () => request<Category[]>('/categories', { auth: false }),
  guest: () => request<Tokens>('/auth/guest', { method: 'POST', auth: false }),
  register: (b: { email: string; password: string; name: string }) => request<Tokens>('/auth/register', { method: 'POST', body: b, auth: false }),
  login: (b: { email: string; password: string }) => request<Tokens>('/auth/login', { method: 'POST', body: b, auth: false }),
  me: () => request<UserOut>('/auth/me'),
  recommend: (b: { latitude: number; longitude: number; category_code: string }, signal?: AbortSignal) =>
    request<MatchingResponse>('/matching/recommendations', { method: 'POST', body: b, signal }),
  routePreview: (b: { latitude: number; longitude: number; hospital_id: number; alternatives?: boolean }) =>
    request<RouteBundle>('/routes/preview', { method: 'POST', body: { alternatives: true, ...b } }),
  hospital: (id: number) => request<HospitalDetail>(`/hospitals/${id}`, { auth: false }),
  createJourney: (b: { category_code: string; hospital_id: number; latitude: number; longitude: number; recommendation_id?: string | null }, idempotencyKey: string) =>
    request<JourneyOut>('/journeys', { method: 'POST', body: b, headers: { 'Idempotency-Key': idempotencyKey } }),
  activeJourney: () => request<JourneyOut | null>('/journeys/active'),
  journey: (id: number) => request<JourneyOut>(`/journeys/${id}`),
  journeyRoute: (id: number, refresh = false) => request<RouteBundle>(`/journeys/${id}/route${refresh ? '?refresh=true' : ''}`),
  depart: (id: number) => request<JourneyOut>(`/journeys/${id}/depart`, { method: 'POST' }),
  cancelJourney: (id: number) => request<JourneyOut>(`/journeys/${id}/cancel`, { method: 'POST' }),
  changeDestination: (id: number, b: { hospital_id: number; reason?: string; recommendation_id?: string | null }) =>
    request<JourneyOut>(`/journeys/${id}/change-destination`, { method: 'POST', body: b }),
  setConsent: (id: number, granted: boolean) => request<JourneyOut>(`/journeys/${id}/location-consent`, { method: 'PUT', body: { granted } }),
  pushLocation: (id: number, latitude: number, longitude: number) => request<JourneyOut>(`/journeys/${id}/location`, { method: 'PUT', body: { latitude, longitude } }),
  // staff
  staffHospital: () => request<HospitalDetail>('/hospital/me'),
  staffRequests: (status?: string) => request<RequestOut[]>(`/hospital/requests${status ? `?status=${status}` : ''}`),
  staffRespond: (id: number, decision: 'accepted' | 'declined', note?: string) => request<RequestOut>(`/hospital/requests/${id}/respond`, { method: 'POST', body: { decision, note: note || null } }),
  staffStatus: (id: number, status: Exclude<RequestStatus, 'pending' | 'accepted' | 'declined'>, note?: string) => request<RequestOut>(`/hospital/requests/${id}/status`, { method: 'POST', body: { status, note: note || null } }),
  staffJourney: (id: number) => request<JourneyOut | null>(`/hospital/requests/${id}/journey`),
  setCapability: (hid: number, b: { capability_code: string; status: CapabilityOut['status']; evidence?: string | null; verified?: boolean }) =>
    request<CapabilityOut>(`/hospitals/${hid}/capabilities`, { method: 'PUT', body: b }),
  setResource: (hid: number, b: { resource_code: string; available: number; total: number | null }) => request<ResourceOut>(`/hospitals/${hid}/resources`, { method: 'PUT', body: b }),
  nearby: (lat: number, lon: number) => request<HospitalBase[]>(`/hospitals/nearby?lat=${lat}&lon=${lon}`, { auth: false }),
}
