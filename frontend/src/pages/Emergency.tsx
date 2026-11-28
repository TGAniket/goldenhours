import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { ArrowRight, Phone } from 'lucide-react'
import { api } from '../lib/api'
import { useFlow } from '../lib/flow'
import { metaFor } from '../lib/emergency'
import { ErrorBlock, Spinner, cx } from '../components/ui'
import { Steps } from '../components/Steps'

export default function Emergency() {
  const nav = useNavigate(); const { category, setCategory } = useFlow()
  const q = useQuery({ queryKey: ['categories'], queryFn: api.categories, staleTime: 3_600_000 })
  const sel = q.data?.find((c) => c.code === category)
  return (
    <div className="mx-auto max-w-5xl px-4 pb-32 pt-8 sm:px-6">
      <Steps step={1} />
      <h1 className="mt-6 text-3xl font-extrabold sm:text-4xl">What is the emergency?</h1>
      <p className="mt-2 text-ink-700">Choose the closest match. <span lang="hi" className="font-medium">आपातकाल का प्रकार चुनें।</span></p>
      <div className="mt-6">
        {q.isPending && <Spinner label="Loading emergency types" />}
        {q.isError && <ErrorBlock error={q.error} onRetry={() => q.refetch()} title="Couldn’t load emergency types" />}
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" role="radiogroup" aria-label="Emergency type">
          {q.data?.map((c, i) => {
            const m = metaFor(c.code); const Icon = m.icon; const on = category === c.code
            return (
              <motion.li key={c.code} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <button role="radio" aria-checked={on} onClick={() => setCategory(c.code)}
                  className={cx('group flex h-full min-h-[148px] w-full flex-col items-start justify-between rounded-xl border-2 p-4 text-left transition-all', on ? 'border-ink-800 bg-ink-800 text-paper shadow-lift' : 'border-paper-300 bg-white hover:border-mint-500 hover:shadow-lift')}>
                  <span className={cx('grid h-12 w-12 place-items-center rounded-lg', on ? 'bg-mint-500 text-ink-900' : 'bg-mint-500/15 text-ink-700 group-hover:bg-mint-500/25')}><Icon size={26} aria-hidden /></span>
                  <span><span className="block text-[17px] font-extrabold leading-tight">{c.label}</span><span lang="hi" className={cx('mt-0.5 block text-sm font-semibold', on ? 'text-mint-300' : 'text-ink-600')}>{m.hindi}</span><span className={cx('mt-1 block text-xs leading-snug', on ? 'text-paper/70' : 'text-ink-600/80')}>{m.hint}</span></span>
                </button>
              </motion.li>
            )
          })}
        </ul>
      </div>

      {sel && (
        <motion.section key={sel.code} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-live="polite" className="mt-6 overflow-hidden rounded-xl border border-paper-300 bg-white">
          <div className="flex items-center gap-2 border-b border-paper-300 bg-sig-soft px-4 py-3 text-sig-dark"><Phone size={16} aria-hidden /><p className="text-sm font-bold">Call 112 now if life-threatening <span lang="hi" className="font-semibold">— तुरंत 112 पर कॉल करें</span></p></div>
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <div><p className="eyebrow">While you get ready</p><p className="mt-1.5 leading-relaxed">{metaFor(sel.code).en}</p></div>
            <div lang="hi"><p className="eyebrow">इस बीच</p><p className="mt-1.5 leading-relaxed">{metaFor(sel.code).hi}</p></div>
          </div>
          <p className="border-t border-paper-300 bg-paper-100 px-4 py-2 text-xs text-ink-600">General first-aid reminders, not medical advice. This prototype’s hospital rules are not clinical triage.</p>
        </motion.section>
      )}

      <div className="fixed inset-x-0 bottom-0 z-[1000] border-t border-paper-300 bg-paper/95 backdrop-blur" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <p className="truncate text-sm text-ink-700">{sel ? <>Selected: <strong>{sel.label}</strong></> : 'Select an emergency type to continue'}</p>
          <button disabled={!sel} onClick={() => nav('/location')} className="btn-primary min-h-[52px] px-7 text-base">Continue <ArrowRight size={18} aria-hidden /></button>
        </div>
      </div>
    </div>
  )
}
