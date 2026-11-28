import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Crosshair, LocateFixed, Loader2, MapPin, ShieldCheck } from 'lucide-react'
import { useFlow, type Loc } from '../lib/flow'
import { Notice } from '../components/ui'
import { Steps } from '../components/Steps'
import GhMap from '../components/Map'


const GPS_ERR: Record<number, string> = {
  1: 'Location permission was denied. You can allow it in your browser’s site settings and retry, or drop a pin on the map instead.',
  2: 'Your device couldn’t determine its position. Try again, move near a window, or drop a pin on the map.',
  3: 'Finding your location took too long. Try again, or drop a pin on the map.',
}
const valid = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

export default function LocationPage() {
  const nav = useNavigate(); const { category, location, setLocation } = useFlow()
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null)
  const [lat, setLat] = useState(location ? String(location.latitude) : ''); const [lon, setLon] = useState(location ? String(location.longitude) : '')
  const [consent, setConsent] = useState(false)
  const set = useCallback((l: Loc) => { setLocation(l); setLat(l.latitude.toFixed(6)); setLon(l.longitude.toFixed(6)); setErr(null) }, [setLocation])

  const gps = () => {
    if (!('geolocation' in navigator)) { setErr('This browser doesn’t support location. Drop a pin on the map instead.'); return }
    setBusy(true); setErr(null)
    navigator.geolocation.getCurrentPosition(
      (p) => { setBusy(false); set({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy_m: p.coords.accuracy, source: 'gps' }) },
      (e) => { setBusy(false); setErr(GPS_ERR[e.code] ?? 'Could not get your location.') },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 })
  }
  useEffect(() => { if (location) setConsent(false) }, [location])
  if (!category) return <Navigate to="/emergency" replace />

  const applyManual = () => {
    const a = parseFloat(lat), b = parseFloat(lon)
    if (!valid(a, b)) { setErr('Enter a valid latitude (−90 to 90) and longitude (−180 to 180).'); return }
    set({ latitude: a, longitude: b, source: 'manual' })
  }
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 pb-10 pt-8 sm:px-6 lg:grid-cols-[420px_1fr]">
      <div>
        <Steps step={2} />
        <h1 className="mt-6 text-3xl font-extrabold sm:text-4xl">Where are you?</h1>
        <p className="mt-2 text-ink-700">We use this to find hospitals nearby and estimate travel time. <span lang="hi" className="font-medium">आपकी जगह कहाँ है?</span></p>

        <button onClick={gps} disabled={busy} className="btn-primary mt-6 min-h-[56px] w-full text-base">{busy ? <><Loader2 className="animate-spin" size={20} aria-hidden />Finding your location…</> : <><LocateFixed size={20} aria-hidden />Use my current location</>}</button>
        <div aria-live="polite">{err && <div className="mt-3"><Notice tone="bad" title="Location problem">{err}<button onClick={gps} className="mt-2 block min-h-[40px] font-bold underline underline-offset-4">Retry GPS</button></Notice></div>}</div>

        <div className="my-5 flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-ink-600"><span className="h-px flex-1 bg-paper-300" />or<span className="h-px flex-1 bg-paper-300" /></div>
        <p className="flex items-center gap-2 text-sm font-semibold"><MapPin size={16} aria-hidden />Tap the map to drop a pin, or enter coordinates</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="text-xs font-bold text-ink-600">Latitude<input className="field mt-1" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="21.2514" /></label>
          <label className="text-xs font-bold text-ink-600">Longitude<input className="field mt-1" inputMode="decimal" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="81.6296" /></label>
        </div>
        <button onClick={applyManual} className="btn-ghost mt-2 min-h-[44px] w-full"><Crosshair size={16} aria-hidden />Use these coordinates</button>

        <div className="mt-6 rounded-xl border border-paper-300 bg-white p-4">
          <p className="flex items-center gap-2 font-bold"><ShieldCheck size={18} className="text-mint-700" aria-hidden />What happens to your location</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink-700">
            <li>It is sent to the GoldenHour server to rank nearby hospitals, and saved with that recommendation.</li>
            <li>A hospital receives this point <strong>only if you send it a coordination request</strong> — you’ll be asked first.</li>
            <li>Live location sharing is separate, off by default, and can be turned off any time.</li>
          </ul>
          <label className="mt-3 flex min-h-[44px] cursor-pointer items-start gap-3 text-sm font-semibold"><input type="checkbox" className="mt-1 h-5 w-5 accent-[#123F3A]" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={!location} />I understand, and agree to use this location to find hospitals.</label>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button onClick={() => nav('/emergency')} className="btn-ghost"><ArrowLeft size={18} aria-hidden />Back</button>
          <button disabled={!location || !consent} onClick={() => nav('/finding')} className="btn-sig min-h-[52px] flex-1 text-base">Find hospitals <ArrowRight size={18} aria-hidden /></button>
        </div>
      </div>
      <div className="relative h-[52vh] min-h-[320px] overflow-hidden rounded-2xl border border-paper-300 shadow-lift lg:h-[calc(100dvh-8rem)]">
        <GhMap className="h-full w-full" patient={location ? { lat: location.latitude, lon: location.longitude } : null} onPick={(a, b) => set({ latitude: a, longitude: b, source: 'map' })} fitToken={location ? `${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}` : 'init'} label="Location picker map. Click to place a pin." />
        {!location && <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center"><span className="rounded-full bg-ink-900/90 px-4 py-2 text-sm font-semibold text-paper shadow-lift">Tap anywhere to drop a pin</span></div>}
        {location && <div className="absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-2 text-xs shadow-lift"><p className="font-bold">{location.source === 'gps' ? 'GPS location' : location.source === 'map' ? 'Pin placed on map' : 'Entered coordinates'}</p><p className="tabular-nums text-ink-700">{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}{location.accuracy_m ? ` · ±${Math.round(location.accuracy_m)} m` : ''}</p></div>}
      </div>
    </div>
  )
}
