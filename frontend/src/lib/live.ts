import { useEffect, useRef, useState } from 'react'
import { WS_BASE, authStore } from './api'

export type LiveState = 'connecting' | 'live' | 'polling' | 'offline'
/**
 * WebSocket with an honest polling fallback. `state` is 'live' only while the socket is actually open;
 * otherwise 'polling' (we call onPoll every pollMs) and a reconnect is retried periodically.
 */
export function useLive(path: string | null, onEvent: (msg: Record<string, unknown>) => void, onPoll: () => void, pollMs = 5000): LiveState {
  const [state, setState] = useState<LiveState>('connecting')
  const evRef = useRef(onEvent); const pollRef = useRef(onPoll)
  evRef.current = onEvent; pollRef.current = onPoll
  useEffect(() => {
    if (!path) return
    let ws: WebSocket | null = null, pingT: number | undefined, pollT: number | undefined, retryT: number | undefined, closed = false
    const stopPoll = () => { if (pollT) { clearInterval(pollT); pollT = undefined } }
    const startPoll = () => { setState(navigator.onLine ? 'polling' : 'offline'); if (!pollT) pollT = window.setInterval(() => pollRef.current(), pollMs) }
    const connect = () => {
      const tok = authStore.get()?.access
      if (!tok || closed) return startPoll()
      try { ws = new WebSocket(`${WS_BASE}${path}?token=${encodeURIComponent(tok)}`) } catch { startPoll(); retryT = window.setTimeout(connect, 15000); return }
      ws.onopen = () => { stopPoll(); setState('live'); pollRef.current(); pingT = window.setInterval(() => { try { ws?.send('ping') } catch { /* closing */ } }, 25000) }
      ws.onmessage = (e) => { try { evRef.current(JSON.parse(e.data as string) as Record<string, unknown>) } catch { /* ignore non-json */ } }
      ws.onclose = () => { clearInterval(pingT); if (closed) return; startPoll(); pollRef.current(); retryT = window.setTimeout(connect, 15000) }
      ws.onerror = () => { try { ws?.close() } catch { /* ignore */ } }
    }
    connect()
    const online = () => { if (!ws || ws.readyState > 1) { clearTimeout(retryT); connect() } }
    window.addEventListener('online', online)
    return () => { closed = true; clearInterval(pingT); stopPoll(); clearTimeout(retryT); window.removeEventListener('online', online); try { ws?.close() } catch { /* ignore */ } }
  }, [path, pollMs])
  return state
}
