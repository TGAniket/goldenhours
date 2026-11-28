import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { ArrowLeft, Lock, ShieldPlus } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { ErrorBlock, Logo } from '../components/ui'

export function StaffLogin() {
  const { signIn } = useAuth(); const nav = useNavigate()
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('')
  const m = useMutation({ mutationFn: () => signIn(email.trim(), password, { staffOnly: true }), onSuccess: () => nav('/staff', { replace: true }) })
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate() }
  return (
    <div className="on-dark grid min-h-[100dvh] bg-ink-900 text-paper lg:grid-cols-[1fr_560px]">
      <div className="relative hidden overflow-hidden p-12 lg:block">
        <svg className="absolute inset-0 h-full w-full opacity-[0.14]" viewBox="0 0 800 800" preserveAspectRatio="xMidYMid slice" aria-hidden>{Array.from({ length: 12 }).map((_, i) => <circle key={i} cx="260" cy="560" r={40 + i * 46} fill="none" stroke="#7BC9B0" strokeWidth="1" />)}</svg>
        <Logo dark />
        <div className="relative mt-40 max-w-md"><p className="eyebrow !text-mint-300">Hospital console</p><h1 className="mt-3 text-5xl font-extrabold leading-[1.05]">Requests, answered clearly.</h1><p className="mt-5 text-lg leading-relaxed text-paper/70">See incoming coordination requests for your hospital, accept or decline them, and keep patients informed. Your account only ever sees your own hospital.</p></div>
      </div>
      <div className="flex flex-col justify-center bg-paper p-6 text-ink-900 sm:p-12">
        <Link to="/" className="mb-8 inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-ink-700"><ArrowLeft size={16} aria-hidden />GoldenHour home</Link>
        <span className="grid h-12 w-12 place-items-center rounded-lg bg-ink-800 text-mint-400"><ShieldPlus size={24} aria-hidden /></span>
        <h2 className="mt-4 text-3xl font-extrabold">Hospital staff sign in</h2>
        <p className="mt-1 text-ink-700">Use the account issued for your hospital.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <label className="block text-sm font-bold">Email<input className="field mt-1" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-bold">Password<input className="field mt-1" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {m.isError && <ErrorBlock error={m.error} title="Couldn’t sign in" />}
          <button className="btn-primary w-full min-h-[52px] text-base" disabled={m.isPending}><Lock size={16} aria-hidden />{m.isPending ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="mt-6 text-xs leading-relaxed text-ink-600">Prototype environment. Requests and hospital responses here are demo data and are not connected to real hospital systems.</p>
      </div>
    </div>
  )
}
