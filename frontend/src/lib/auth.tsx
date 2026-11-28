import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { api, authStore } from './api'
import type { Role } from './types'

interface AuthCtx {
  role: Role | null
  authed: boolean
  isStaff: boolean
  ensurePatientSession: () => Promise<void>
  signIn: (email: string, password: string, opts?: { staffOnly?: boolean }) => Promise<Role>
  register: (name: string, email: string, password: string) => Promise<void>
  signOut: () => void
}
const Ctx = createContext<AuthCtx | null>(null)
const snap = () => authStore.get()?.refresh ?? null
let cachedRole: Role | null = null
const roleSnap = () => { const r = authStore.get()?.role ?? null; cachedRole = r; return cachedRole }

export function AuthProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore(authStore.subscribe, snap)
  const role = useSyncExternalStore(authStore.subscribe, roleSnap)
  const ensurePatientSession = useCallback(async () => {
    const cur = authStore.get()
    if (cur && cur.role !== 'hospital_staff') return
    authStore.set(await api.guest())  // staff tokens are never reused for the patient flow
  }, [])
  const signIn = useCallback(async (email: string, password: string, opts?: { staffOnly?: boolean }) => {
    const t = await api.login({ email, password })
    if (opts?.staffOnly && t.role !== 'hospital_staff') throw new Error('This account is not a hospital staff account.')
    authStore.set(t)
    return t.role
  }, [])
  const register = useCallback(async (name: string, email: string, password: string) => { authStore.set(await api.register({ name, email, password })) }, [])
  const signOut = useCallback(() => authStore.clear(), [])
  useEffect(() => { const h = () => authStore.clear(); window.addEventListener('gh:auth-expired', h); return () => window.removeEventListener('gh:auth-expired', h) }, [])
  const value = useMemo<AuthCtx>(() => ({ role, authed: !!token, isStaff: role === 'hospital_staff', ensurePatientSession, signIn, register, signOut }), [role, token, ensurePatientSession, signIn, register, signOut])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
export function useAuth() { const c = useContext(Ctx); if (!c) throw new Error('useAuth outside AuthProvider'); return c }
