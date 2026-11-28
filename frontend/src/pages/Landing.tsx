import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { ArrowRight, BadgeCheck, CircleHelp, CircleSlash, FlaskConical, ListChecks, LocateFixed, MapPinned, Route, ServerOff, ShieldPlus } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Badge, Logo, Notice, cx } from '../components/ui'
import { Call112 } from '../components/Layout'
import { STATUS } from '../lib/format'
import { useFlow } from '../lib/flow'

function Contours() {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.16]" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
      {Array.from({ length: 11 }).map((_, i) => (
        <path key={i} d={`M-50 ${120 + i * 62} C 200 ${60 + i * 58}, 340 ${210 + i * 52}, 600 ${150 + i * 60} S 1000 ${40 + i * 64}, 1260 ${130 + i * 58}`} fill="none" stroke="#7BC9B0" strokeWidth="1" />
      ))}
    </svg>
  )
}
function Pulse() {
  return (
    <svg viewBox="0 0 640 120" className="w-full max-w-xl" aria-hidden>
      <path d="M0 64 H190 l22-44 38 92 34-70 22 22 H640" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="animate-dash" strokeDasharray="120 120" d="M0 64 H190 l22-44 38 92 34-70 22 22 H640" fill="none" stroke="#58B99D" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function Landing() {
  const nav = useNavigate(); const { authed, isStaff } = useAuth(); const { reset } = useFlow()
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, retry: 1, staleTime: 30_000 })
  const active = useQuery({ queryKey: ['active-journey'], queryFn: api.activeJourney, enabled: authed && !isStaff, retry: false })
  const down = health.isError
  return (
    <div>
      <section className="on-dark relative isolate overflow-hidden bg-ink-900 text-paper">
        <Contours />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-ink-950/60 to-transparent" />
        <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pb-24">
          <div className="flex items-center justify-between">
            <Logo dark />
            <div className="flex items-center gap-2"><Link to={isStaff ? '/staff' : '/staff/login'} className="btn-ghost-dark hidden min-h-[44px] px-4 text-sm sm:inline-flex"><ShieldPlus size={16} aria-hidden />For hospitals</Link><Call112 dark /></div>
          </div>
          <div className="mt-14 grid items-end gap-10 lg:mt-24 lg:grid-cols-[1.15fr_.85fr]">
            <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: 'easeOut' }}>
              <p className="eyebrow !text-mint-300">Emergency hospital discovery · Raipur area · Prototype</p>
              <h1 className="mt-4 text-[2.6rem] font-extrabold leading-[1.02] sm:text-6xl lg:text-[4.4rem]">The right hospital.<br /><span className="text-mint-400">The right resources.</span><br />Not a second wasted.</h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-paper/75">Tell us the emergency and where you are. GoldenHour compares nearby hospitals whose <em className="not-italic font-semibold text-paper">listed</em> capabilities fit, and shows exactly what is known — and what isn’t.</p>
              <div className="mt-9 flex flex-wrap items-center gap-3">
                <button onClick={() => { reset(); nav('/emergency') }} className="btn-sig min-h-[56px] px-8 text-lg shadow-pop">Find a hospital now <ArrowRight size={20} aria-hidden /></button>
                <a href="tel:112" className="btn-ghost-dark min-h-[56px] px-6 text-base">If life-threatening, call 112 first</a>
              </div>
              <div className="mt-10 hidden sm:block"><Pulse /></div>
            </motion.div>
            <motion.aside initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.15, ease: 'easeOut' }} aria-label="How it works" className="rounded-2xl border border-white/12 bg-ink-950/45 p-6 backdrop-blur-sm">
              <p className="eyebrow !text-mint-300">Three steps, under a minute</p>
              <ol className="mt-5 space-y-5">
                {[[ListChecks, 'Choose the emergency', 'One tap — no questionnaire.'], [LocateFixed, 'Share your location', 'GPS or drop a pin. Only with your consent.'], [MapPinned, 'Compare hospitals', 'Capabilities, evidence, distance and ETA.']].map(([I, t, d], i) => {
                  const Icon = I as typeof ListChecks
                  return <li key={i} className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-mint-500/15 text-mint-300"><Icon size={22} aria-hidden /></span><div><p className="font-bold">{i + 1}. {t as string}</p><p className="text-sm text-paper/65">{d as string}</p></div></li>
                })}
              </ol>
            </motion.aside>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-3 px-4 pt-6 sm:px-6">
        {down && <Notice tone="bad" icon={<ServerOff size={18} />} title="GoldenHour server is not reachable">We can’t find hospitals right now. If this is an emergency, call 112. You can retry in a moment.</Notice>}
        {active.data && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-mint-600/30 bg-mint-500/10 p-4">
            <div><p className="font-bold">You have an active request to {active.data.hospital.name}</p><p className="text-sm text-ink-700">Status: {STATUS[active.data.status].label}</p></div>
            <Link to="/journey" className="btn-primary" onClick={() => undefined}>Resume journey <ArrowRight size={18} aria-hidden /></Link>
          </div>
        )}
      </div>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <p className="eyebrow">Honest by design</p>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-4xl">We show what is known — and what is not.</h2>
            <p className="mt-4 max-w-md leading-relaxed text-ink-700">Hospital data in this prototype comes from imported listings and a few official pages. Most hospitals have <strong>unknown</strong> capabilities, so they are never presented as suitable. Nothing is guessed to fill the screen.</p>
          </div>
          <dl className="divide-y divide-paper-300 rounded-xl border border-paper-300 bg-white">
            {[
              [<Badge tone="good" icon={<BadgeCheck size={12} />}>Listed present</Badge>, 'A source lists this capability. It is not manually verified and may be out of date — confirm by phone.'],
              [<Badge tone="neutral" icon={<CircleHelp size={12} />}>Unknown</Badge>, 'No evidence either way. Treated as not confirmed — never as available.'],
              [<Badge tone="warn" icon={<FlaskConical size={12} />}>Simulated</Badge>, 'Demo availability numbers. Not real-time hospital capacity.'],
              [<Badge tone="bad" icon={<CircleSlash size={12} />}>Not a dispatch</Badge>, 'GoldenHour sends a coordination request. It does not send an ambulance or guarantee admission.'],
            ].map(([b, t], i) => <div key={i} className="grid gap-2 p-4 sm:grid-cols-[170px_1fr] sm:items-center"><dt>{b}</dt><dd className="text-sm leading-relaxed text-ink-700">{t}</dd></div>)}
          </dl>
        </div>
      </section>

      <section className="border-t border-paper-300 bg-paper-100">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-3">
          {[[Route, 'Estimated travel times', 'Static road-network estimates when routing is available; labelled straight-line estimates otherwise. No live traffic.'], [ShieldPlus, 'For hospital staff', 'Sign in to the console to receive and answer coordination requests.'], [CircleSlash, 'Prototype', 'Covers the Raipur area. Not a clinical triage tool. In an emergency, call 112.']].map(([I, t, d], i) => {
            const Icon = I as typeof Route
            return <div key={i} className={cx('flex gap-3')}><Icon size={20} className="mt-1 shrink-0 text-ink-600" aria-hidden /><div><p className="font-bold">{t as string}</p><p className="mt-1 text-sm leading-relaxed text-ink-700">{d as string}</p>{i === 1 && <Link to="/staff/login" className="mt-2 inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-ink-800 underline underline-offset-4">Staff sign in <ArrowRight size={14} /></Link>}</div></div>
          })}
        </div>
      </section>
    </div>
  )
}
