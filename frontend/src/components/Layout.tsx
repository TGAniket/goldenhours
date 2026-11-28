import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LogOut, Phone, ShieldPlus } from 'lucide-react'
import { Logo } from './ui'
import { useAuth } from '../lib/auth'

export function Call112({ dark }: { dark?: boolean }) {
  return (
    <a href="tel:112" className={dark ? 'inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 px-3.5 text-sm font-bold text-paper hover:bg-white/10' : 'inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-sig px-3.5 text-sm font-bold text-white hover:bg-sig-dark'}>
      <Phone size={16} aria-hidden /> Call 112
    </a>
  )
}

export function PatientLayout() {
  const { isStaff } = useAuth()
  return (
    <div className="flex min-h-[100dvh] flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-[1100] border-b border-paper-300 bg-paper/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" aria-label="GoldenHour home"><Logo /></Link>
          <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-3">
            <NavLink to={isStaff ? '/staff' : '/staff/login'} className="hidden min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-700 hover:bg-paper-100 sm:inline-flex"><ShieldPlus size={16} aria-hidden />For hospitals</NavLink>
            <Call112 />
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
    </div>
  )
}

export function StaffTopbar({ hospital }: { hospital?: string }) {
  const { signOut } = useAuth(); const nav = useNavigate()
  return (
    <header className="border-b border-white/10 bg-ink-900 text-paper">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3"><Link to="/" aria-label="GoldenHour home"><Logo dark /></Link><span className="hidden h-6 w-px bg-white/20 sm:block" /><span className="hidden truncate text-sm font-semibold text-mint-300 sm:block">{hospital ? `${hospital}` : 'Hospital console'}</span></div>
        <button onClick={() => { signOut(); nav('/staff/login') }} className="btn-ghost-dark min-h-[40px] px-3 text-sm"><LogOut size={16} aria-hidden />Sign out</button>
      </div>
    </header>
  )
}
