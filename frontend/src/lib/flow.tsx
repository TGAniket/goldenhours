import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { MatchingResponse } from './types'

export interface Loc { latitude: number; longitude: number; source: 'gps' | 'map' | 'manual'; accuracy_m?: number }
interface FlowState { category: string | null; location: Loc | null; recommendation: MatchingResponse | null; journeyId: number | null }
interface FlowCtx extends FlowState {
  setCategory: (c: string | null) => void
  setLocation: (l: Loc | null) => void
  setRecommendation: (r: MatchingResponse | null) => void
  setJourneyId: (id: number | null) => void
  reset: () => void
}
const KEY = 'gh.flow.v1'
const empty: FlowState = { category: null, location: null, recommendation: null, journeyId: null }
function load(): FlowState { try { return { ...empty, ...(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<FlowState>) } } catch { return empty } }
const Ctx = createContext<FlowCtx | null>(null)

export function FlowProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<FlowState>(load)
  const patch = useCallback((p: Partial<FlowState>) => setS((cur) => { const n = { ...cur, ...p }; try { sessionStorage.setItem(KEY, JSON.stringify(n)) } catch { /* ignore */ } return n }), [])
  const value = useMemo<FlowCtx>(() => ({
    ...s,
    // a new emergency type or location invalidates earlier recommendations
    setCategory: (category) => patch({ category, recommendation: null }),
    setLocation: (location) => patch({ location, recommendation: null }),
    setRecommendation: (recommendation) => patch({ recommendation }),
    setJourneyId: (journeyId) => patch({ journeyId }),
    reset: () => { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } setS(empty) },
  }), [s, patch])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useFlow() { const c = useContext(Ctx); if (!c) throw new Error('useFlow outside FlowProvider'); return c }
