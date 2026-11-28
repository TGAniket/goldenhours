// Mirrors backend/app/schemas*.py. Hand-written and deliberately close to the backend names.
export type Role = 'guest' | 'patient' | 'hospital_staff' | 'admin'
export interface Tokens { access_token: string; refresh_token: string; token_type: string; role: Role }
export interface UserOut { id: number; email: string | null; name: string; role: Role; is_guest: boolean }

export interface Category { code: string; label: string; required: string[]; preferred: string[]; disclaimer: string }

export type CapStatus = 'present' | 'missing' | 'unknown'
export interface CapabilityDetail { code: string; label: string; role: 'required' | 'preferred'; status: CapStatus; verified: boolean; evidence: string | null }
export interface CapabilityEvaluation {
  required: string[]; required_present: string[]; required_missing: string[]; required_unknown: string[]; required_unverified: string[]
  preferred: string[]; preferred_present: string[]; preferred_missing: string[]; preferred_unknown: string[]
  eligible: boolean; explanation: string; details: CapabilityDetail[]
}
export interface TravelEstimate { distance_km: number; duration_min: number; straight_line_km: number; source: 'osrm' | 'fallback_estimate'; is_estimate: boolean; note: string }
export interface ResourceInfo { resource_code: string; label: string; available: number | null; total: number | null; status: 'unknown' | 'simulated' | 'simulated_stale' | 'reported' | 'stale'; simulated: boolean; updated_at: string | null; age_minutes: number | null; note: string }
export interface ScoreFactor { name: string; points: number; max_points: number; detail: string }
export interface HospitalRecommendation {
  rank: number; is_primary: boolean; hospital_id: number; name: string; address: string | null; phone: string | null
  latitude: number; longitude: number; eligibility: 'eligible' | 'not_confirmed'; score: number | null; score_breakdown: ScoreFactor[]
  evaluation: CapabilityEvaluation; travel: TravelEstimate; resources: ResourceInfo[]; verification_status: string
  data_collected_at: string | null; data_age_days: number | null; reasons: string[]; warnings: string[]
}
export interface MatchingResponse {
  recommendation_id: string; algorithm_version: string; generated_at: string
  emergency_category: { code: string; label: string; required: string[]; preferred: string[] }
  patient_location: { latitude: number; longitude: number }
  search_radius_km: number; radius_expanded: boolean; candidate_count: number; eligible_count: number
  recommendations: HospitalRecommendation[]; fallback_hospitals: HospitalRecommendation[]
  exclusion_summary: { excluded_count: number; excluded_missing_required: number; excluded_unknown_required: number; by_capability: Record<string, Record<string, number>> }
  travel_estimate_source: 'osrm' | 'fallback_estimate' | 'mixed' | 'none'
  data_limitations: string[]; emergency_notice: string
}

export interface RouteOut { id: string; is_primary: boolean; distance_km: number; duration_min: number; geometry: { type: 'LineString'; coordinates: [number, number][] } | null; direct_line: [number, number][] | null; source: 'osrm' | 'fallback_estimate' }
export interface RouteBundle { destination: { hospital_id: number; name: string; latitude: number; longitude: number }; origin: { latitude: number; longitude: number }; source: 'osrm' | 'fallback_estimate'; is_estimate: boolean; primary_route_id: string; routes: RouteOut[]; computed_at: string; warnings: string[] }

export interface HospitalBase {
  id: number; name: string; address: string | null; city: string | null; latitude: number; longitude: number; phone: string | null; website: string | null
  source: string; source_ref: string | null; verification_status: string; collected_at: string | null; updated_at: string
  hospital_type: string | null; source_url: string | null; data_flags: string[] | null
}
export interface CapabilityOut { capability_code: string; status: CapStatus; evidence: string | null; verified: boolean; updated_at: string }
export interface ResourceOut { resource_code: string; available: number; total: number | null; simulated: boolean; updated_at: string; label: string }
export interface HospitalDetail extends HospitalBase { capabilities: CapabilityOut[]; resources: ResourceOut[] }

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'preparing' | 'en_route' | 'arrived' | 'completed' | 'cancelled'
export interface ResponseOut { id: number; decision: string; note: string | null; created_at: string }
export interface RequestOut { id: number; category_code: string; hospital_id: number; latitude: number; longitude: number; patient_context: Record<string, unknown> | null; status: RequestStatus; is_demo: boolean; created_at: string; updated_at: string; responses: ResponseOut[]; notice: string }

export interface JourneyOut {
  id: number; request_id: number; status: RequestStatus; status_label: string; category_code: string
  hospital: { id: number; name: string; address: string | null; phone: string | null; latitude: number; longitude: number; verification_status: string }
  patient_departed: boolean; departed_at: string | null; algorithm_version: string | null; recommendation_id: string | null
  recommendation_context: Record<string, unknown> | null; route: RouteBundle | null
  location_sharing: { consent: boolean; consent_at: string | null; last_location?: { latitude: number; longitude: number }; last_location_at?: string }
  destination_history: Array<Record<string, unknown>>; warnings: string[]; notice: string; created_at: string; updated_at: string
}
