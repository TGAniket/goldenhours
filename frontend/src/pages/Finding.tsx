import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { motion } from 'framer-motion'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFlow } from '../lib/flow'
import { ErrorBlock } from '../components/ui'
import { Steps } from '../components/Steps'

// Animated stage text is presentation only. The real work is the single POST /matching/recommendations call.
const STAGES = ['Locating nearby hospitals', 'Checking listed capabilities for this emergency', 'Comparing estimated travel times', 'Preparing your recommendations']

export default function Finding() {
  const nav = useNavigate(); const { category, location, setRecommendation } = useFlow(); const { ensurePatientSession } = useAuth()
  const [stage, setStage] = useState(0); const started = useRef(false)
  const m = useMutation({
    mutationFn: async () => {
      await ensurePatientSession()
      const [res] = await Promise.all([api.recommend({ latitude: location!.latitude, longitude: location!.longitude, category_code: category! }), new Promise((r) => setTimeout(r, 1500))])
      return res
    },
    onSuccess: (r) => { setRecommendation(r); nav('/results', { replace: true }) },
  })
  useEffect(() => { if (category && location && !started.current) { started.current = true; m.mutate() } }, [category, location, m])
  useEffect(() => { if (!m.isPending) return; const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 900); return () => clearInterval(t) }, [m.isPending])
  if (!category || !location) return <Navigate to={category ? '/location' : '/emergency'} replace />
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-2xl flex-col items-center justify-center px-4 py-10 text-center">
      <div className="self-start"><Steps step={3} /></div>
      <div className="relative mt-14 grid h-40 w-40 place-items-center" aria-hidden>
        {[0, 0.66, 1.33].map((d) => <span key={d} className="absolute h-24 w-24 rounded-full border-2 border-mint-500 motion-safe:animate-ring" style={{ animationDelay: `${d}s` }} />)}
        <span className="grid h-16 w-16 place-items-center rounded-full bg-ink-800 text-mint-400 shadow-lift"><svg width="30" height="30" viewBox="0 0 32 32"><path d="M3 17h6l3-8 5 15 3-7h9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
      </div>
      {!m.isError && (
        <>
          <h1 className="mt-8 text-2xl font-extrabold">Finding hospitals for you</h1>
          <ul className="mt-5 w-full max-w-sm space-y-2.5 text-left" aria-live="polite">
            {STAGES.map((s, i) => (
              <motion.li key={s} initial={false} animate={{ opacity: i <= stage ? 1 : 0.35 }} className="flex items-center gap-3 text-[15px] font-semibold">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-paper-200">{i < stage ? <Check size={14} className="text-mint-700" /> : i === stage ? <Loader2 size={14} className="animate-spin" /> : null}</span>{s}
              </motion.li>
            ))}
          </ul>
          <p className="mt-8 text-sm text-ink-600">If this is life-threatening, don’t wait — call <a href="tel:112" className="font-bold underline">112</a>.</p>
        </>
      )}
      {m.isError && (
        <div className="mt-8 w-full text-left">
          <ErrorBlock error={m.error} title="We couldn’t get recommendations" onRetry={() => { setStage(0); m.mutate() }} />
          <p className="mt-3 text-sm text-ink-700">If this is an emergency, call <a href="tel:112" className="font-bold underline">112</a> now.</p>
          <button onClick={() => nav('/location')} className="btn-ghost mt-3"><ArrowLeft size={16} />Change location</button>
        </div>
      )}
    </div>
  )
}
