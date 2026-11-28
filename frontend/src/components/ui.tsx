import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, CircleHelp, Loader2, Radio, RefreshCw, WifiOff, X } from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { VERIFICATION } from '../lib/format'
import type { LiveState } from '../lib/live'
import { ApiError } from '../lib/api'

export const cx = (...a: Array<string | false | null | undefined>) => a.filter(Boolean).join(' ')

export function Logo({ dark = false, size = 28 }: { dark?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="GoldenHour">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="7" fill={dark ? '#58B99D' : '#0E2F2B'} /><path d="M5 17h5l3-7 5 13 3-6h6" fill="none" stroke={dark ? '#0E2F2B' : '#58B99D'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <span className={cx('text-[19px] font-extrabold tracking-tight', dark ? 'text-paper' : 'text-ink-900')}>GoldenHour</span>
    </span>
  )
}

type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'info' | 'dark'
const TONES: Record<Tone, string> = {
  good: 'bg-mint-500/15 text-ink-700 ring-mint-600/30', warn: 'bg-amber2-soft text-amber2 ring-amber2/25', bad: 'bg-sig-soft text-sig-dark ring-sig/25',
  neutral: 'bg-paper-100 text-ink-700 ring-paper-300', info: 'bg-ink-800/8 text-ink-800 ring-ink-800/15', dark: 'bg-ink-800 text-paper ring-ink-800',
}
export function Badge({ tone = 'neutral', icon, children, title }: { tone?: Tone; icon?: ReactNode; children: ReactNode; title?: string }) {
  return <span title={title} className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset', TONES[tone])}>{icon}{children}</span>
}
export function VerificationBadge({ status }: { status: string }) {
  const v = VERIFICATION[status] ?? { label: status, tone: 'neutral' as const }
  return <Badge tone={v.tone} icon={v.tone === 'good' ? <CheckCircle2 size={12} /> : <CircleHelp size={12} />}>{v.label}</Badge>
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" className="inline-flex items-center gap-2 text-sm text-ink-600"><Loader2 className="animate-spin" size={16} aria-hidden />{label}</span>
}

export function ErrorBlock({ error, onRetry, title = 'Something went wrong' }: { error: unknown; onRetry?: () => void; title?: string }) {
  const e = error as ApiError
  const msg = error instanceof Error ? error.message : 'Unexpected error'
  return (
    <div role="alert" className="rounded-xl border border-sig/25 bg-sig-soft p-4 text-sig-dark">
      <div className="flex items-start gap-3">
        {e?.network ? <WifiOff size={20} className="mt-0.5 shrink-0" /> : <AlertTriangle size={20} className="mt-0.5 shrink-0" />}
        <div className="min-w-0 flex-1">
          <p className="font-bold">{e?.network ? 'Connection problem' : title}</p>
          <p className="mt-0.5 text-sm">{msg}</p>
          {onRetry && <button onClick={onRetry} className="btn mt-3 min-h-[40px] bg-white text-sig-dark ring-1 ring-sig/30 hover:bg-white/70"><RefreshCw size={15} />Try again</button>}
        </div>
      </div>
    </div>
  )
}

export function Notice({ tone = 'warn', title, children, icon }: { tone?: 'warn' | 'info' | 'bad'; title?: string; children: ReactNode; icon?: ReactNode }) {
  const c = { warn: 'border-amber2/25 bg-amber2-soft text-amber2', info: 'border-ink-800/15 bg-ink-800/5 text-ink-800', bad: 'border-sig/25 bg-sig-soft text-sig-dark' }[tone]
  return (
    <div className={cx('flex gap-3 rounded-xl border p-3.5 text-sm', c)}>
      <span className="mt-0.5 shrink-0">{icon ?? <AlertTriangle size={18} />}</span>
      <div className="min-w-0">{title && <p className="font-bold">{title}</p>}<div className={cx(title && 'mt-0.5', 'leading-relaxed')}>{children}</div></div>
    </div>
  )
}

export function LiveBadge({ state }: { state: LiveState }) {
  const m = {
    live: { t: 'Live — WebSocket connected', tone: 'good' as Tone, i: <Radio size={12} /> },
    connecting: { t: 'Connecting…', tone: 'neutral' as Tone, i: <Loader2 size={12} className="animate-spin" /> },
    polling: { t: 'Live updates unavailable — checking every few seconds', tone: 'warn' as Tone, i: <RefreshCw size={12} /> },
    offline: { t: 'Offline — will retry', tone: 'bad' as Tone, i: <WifiOff size={12} /> },
  }[state]
  return <Badge tone={m.tone} icon={m.i}>{m.t}</Badge>
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const id = useId(); const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('[data-autofocus],button,input,textarea,select,a')?.focus(), 30)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,select,a[href]')]
        if (!f.length) return
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'
    return () => { clearTimeout(t); document.removeEventListener('keydown', key); document.body.style.overflow = ''; prev?.focus() }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[2000] flex items-end justify-center bg-ink-950/60 p-0 sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} initial={{ y: 28, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-paper shadow-pop sm:rounded-2xl', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-paper-300 bg-paper px-5 py-3.5">
              <h2 id={id} className="text-lg font-extrabold">{title}</h2>
              <button onClick={onClose} aria-label="Close dialog" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-paper-100"><X size={20} /></button>
            </div>
            <div className="p-5">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
