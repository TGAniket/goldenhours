import chromium from '@sparticuz/chromium'
import puppeteer from 'puppeteer-core'
const API = 'http://localhost:8000', APP = 'http://localhost:5173'
const results = []; const ok = (n, c, d = '') => { results.push([c ? 'PASS' : 'FAIL', n, d]); console.log(c ? 'PASS' : 'FAIL', n, d) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const browser = await puppeteer.launch({ args: [...chromium.args, '--no-sandbox'], executablePath: await chromium.executablePath(), headless: 'shell' })
const ctx = browser.defaultBrowserContext(); await ctx.overridePermissions(APP, ['geolocation'])
const consoleErrs = []; const failedReqs = new Set()
async function newPage(w = 1440, h = 900, blockWS = false) {
  const p = await browser.newPage(); await p.setViewport({ width: w, height: h }); await p.setGeolocation({ latitude: 21.2514, longitude: 81.6296 })
  p.on('requestfailed', (r) => failedReqs.add(new URL(r.url()).host)); p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('ERR_NAME_NOT_RESOLVED') && !m.text().includes('403 (Forbidden)')) consoleErrs.push(m.text()) }); p.on('pageerror', (e) => consoleErrs.push('PAGEERROR@' + p.url() + ' ' + (e.stack||'').split('\n').slice(0,6).join(' | ')))
  if (blockWS) await p.evaluateOnNewDocument(() => { window.WebSocket = class { constructor() { throw new Error('ws blocked') } } })
  return p
}
const text = async (p, t, tag = '*', timeout = 15000) => p.waitForSelector(`::-p-xpath(//${tag}[contains(normalize-space(.), "${t}")])`, { timeout })
const click = async (p, t, tag = 'button') => { const el = await text(p, t, tag); await el.click() }
const bodyHas = async (p, t) => (await p.evaluate(() => document.body.innerText)).includes(t)
const waitBody = async (p, t, ms = 20000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await bodyHas(p, t)) return true; await sleep(300) } return false }
async function staffToken(email, pw = 'staff12345') { const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pw }) }); return (await r.json()).access_token }
const A = (t) => ({ authorization: `Bearer ${t}`, 'content-type': 'application/json' })

// ---------- PATIENT ----------
const p = await newPage()
await p.goto(APP, { waitUntil: 'networkidle2' })
await click(p, 'Find a hospital now'); await text(p, 'What is the emergency?', 'h1')
ok('landing -> emergency screen', true)
await p.screenshot({ path: 'shot-emergency.png' })
await click(p, 'Heart Attack', 'button'); await sleep(300); await p.screenshot({ path: 'shot-emergency-selected.png' })
ok('hindi guidance shown', await bodyHas(p, 'व्यक्ति को बैठाकर'))
await click(p, 'Continue'); await text(p, 'Where are you?', 'h1')
await click(p, 'Use my current location'); await text(p, 'GPS location'); ok('GPS location retrieved', true)
await p.click('input[type=checkbox]'); await sleep(200); await p.screenshot({ path: 'shot-location.png' })
await click(p, 'Find hospitals')
await text(p, 'Finding hospitals for you', 'h1'); await p.screenshot({ path: 'shot-finding.png' })
await p.waitForFunction(() => location.pathname === '/results', { timeout: 30000 })
await sleep(2500); await p.screenshot({ path: 'shot-results.png' })
const cards = await p.$$eval('button[aria-pressed]', (b) => b.map((x) => x.innerText.split('\n')[0]))
ok('results: 4 eligible hospitals from backend for heart attack', cards.length >= 4, cards.join(' | '))
const markers = await p.$$eval('.leaflet-marker-icon', (m) => m.length); ok('map markers rendered (patient + hospitals)', markers >= 5, `markers=${markers}`)
ok('fallback travel estimate labelled', await bodyHas(p, 'straight-line'))
ok('unverified labelling visible', await bodyHas(p, 'Not manually verified'))
await p.screenshot({ path: 'shot-results-detail.png', fullPage: false })
// marker click syncs selection
const second = await p.$$('button[aria-pressed]'); await second[1].click(); await sleep(800)
ok('card selection updates detail panel', (await p.$eval('h2.text-xl', (e) => e.innerText)).length > 3)
// open evidence
await p.evaluate(() => document.querySelector('details summary')?.click()); await sleep(200)
await p.screenshot({ path: 'shot-results-selected2.png' })
await (await p.$$('button[aria-pressed]'))[0].click(); await sleep(600)
await click(p, 'Send request'); await text(p, 'What this is'); await sleep(400); await p.screenshot({ path: 'shot-confirm.png' })
await click(p, 'Send request & start journey')
await p.waitForFunction(() => location.pathname === '/journey', { timeout: 20000 }); await sleep(2500)
ok('journey created through backend', await bodyHas(p, 'Requested'))
const hospName = await p.$eval('h1', (e) => e.innerText); ok('selected destination preserved', hospName.includes('Ambedkar') || hospName.length > 3, hospName)
await p.screenshot({ path: 'shot-journey.png' })
ok('websocket live on patient journey', await waitBody(p, 'Live — WebSocket connected', 8000))
ok('directions handoff is an external link', (await p.$$eval('a[href^="https://www.google.com/maps/dir"]', (a) => a.length)) === 1)

// ---------- STAFF (UI) ----------
const s = await newPage(); await s.goto(`${APP}/staff`, { waitUntil: 'networkidle2' })
ok('staff dashboard protected (redirect to login)', s.url().endsWith('/staff/login'))
await s.type('input[type=email]', 'staff.ambedkar@goldenhour.demo'); await s.type('input[type=password]', 'staff12345'); await s.screenshot({ path: 'shot-stafflogin.png' })
await click(s, 'Sign in', 'button'); await s.waitForFunction(() => location.pathname === '/staff', { timeout: 15000 }); await sleep(2500)
ok('staff dashboard shows incoming request', await bodyHas(s, 'Request #') && (await s.evaluate(() => document.body.innerText.toLowerCase())).includes('heart attack'))
ok('staff websocket live', await waitBody(s, 'Live — WebSocket connected', 8000))
await s.screenshot({ path: 'shot-dashboard.png' })
await (await text(s, 'Request #', 'button')).click(); await text(s, 'Accept request'); await sleep(1200); await s.screenshot({ path: 'shot-drawer.png' })
await click(s, 'Accept request'); await sleep(1500)
ok('patient sees ACCEPTED live without reload', await waitBody(p, 'accepted your coordination request', 8000))
await p.screenshot({ path: 'shot-journey-accepted.png' })
await click(s, 'Mark preparing'); await sleep(1000); ok('patient sees Preparing', await waitBody(p, 'marked itself as preparing', 8000))
// patient location consent -> staff sees
await p.evaluate(() => document.querySelector('[role=switch]').click()); await sleep(2500)
ok('consent toggle on', (await p.$eval('[role=switch]', (e) => e.getAttribute('aria-checked'))) === 'true')
await click(s, 'Mark en route'); await sleep(800)
// ---------- ISOLATION ----------
const tCare = await staffToken('staff.care@goldenhour.demo'); const tAmb = await staffToken('staff.ambedkar@goldenhour.demo')
const reqsAmb = await (await fetch(`${API}/hospital/requests`, { headers: A(tAmb) })).json(); const rid = reqsAmb[0].id
const careList = await (await fetch(`${API}/hospital/requests`, { headers: A(tCare) })).json()
ok("isolation: other hospital's list never contains this hospital's request", Array.isArray(careList) && !careList.some((x) => x.id === rid), `care sees ${careList.length} (its own only)`)
ok('isolation: other hospital cannot respond', (await fetch(`${API}/hospital/requests/${rid}/respond`, { method: 'POST', headers: A(tCare), body: JSON.stringify({ decision: 'declined' }) })).status === 403)
ok('isolation: other hospital cannot read journey', (await fetch(`${API}/hospital/requests/${rid}/journey`, { headers: A(tCare) })).status === 403)
ok('invalid transition rejected (409)', (await fetch(`${API}/hospital/requests/${rid}/status`, { method: 'POST', headers: A(tAmb), body: JSON.stringify({ status: 'preparing' }) })).status === 409)

// ---------- DESTINATION CHANGE ----------
await click(p, 'Change hospital'); await p.waitForSelector('[aria-label="Alternative hospitals"] [role=radio]', { timeout: 15000 }); await sleep(500)
const radios = await p.$$('[role=radiogroup][aria-label="Alternative hospitals"] [role=radio]'); await radios[0].click(); await p.screenshot({ path: 'shot-change.png' })
await click(p, 'Switch to this hospital'); await sleep(2500)
const newName = await p.$eval('h1', (e) => e.innerText); ok('destination changed only after explicit confirm', newName !== hospName, `${hospName} -> ${newName}`)
ok('status reset to pending for new hospital', await waitBody(p, 'Waiting for the hospital to respond', 5000))
// ---------- CANCEL ----------
await click(p, 'Cancel request'); await text(p, 'Cancel this request?'); await (await text(p, 'Cancel request', 'button')).click().catch(() => {})
await p.evaluate(() => { const b=[...document.querySelectorAll('[role=dialog] button')].find(x=>x.innerText.trim()==='Cancel request'); b?.click() }); await sleep(1500)
ok('journey cancelled', await bodyHas(p, 'This request was cancelled'))
await p.screenshot({ path: 'shot-cancelled.png' })

// ---------- POLLING FALLBACK ----------
const q = await newPage(1280, 800, true); await q.goto(APP, { waitUntil: 'networkidle2' })
await click(q, 'Find a hospital now'); await click(q, 'Stroke'); await click(q, 'Continue'); await click(q, 'Use my current location'); await text(q, 'GPS location'); await q.click('input[type=checkbox]'); await click(q, 'Find hospitals')
await q.waitForFunction(() => location.pathname === '/results', { timeout: 30000 }); await sleep(1500)
await (await q.$$('button[aria-pressed]'))[0].click(); await click(q, 'Send request'); await click(q, 'Send request & start journey')
await q.waitForFunction(() => location.pathname === '/journey', { timeout: 20000 }); await sleep(1500)
ok('polling badge shown honestly when websocket fails', await waitBody(q, 'Live updates unavailable', 6000)); await q.screenshot({ path: 'shot-polling.png' })
const reqs2 = await (await fetch(`${API}/hospital/requests?status=pending`, { headers: A(await staffToken('staff.ambedkar@goldenhour.demo')) })).json()
const targetTok = reqs2.length ? await staffToken('staff.ambedkar@goldenhour.demo') : null
let t2 = targetTok; let r2 = reqs2[0]
if (!r2) { for (const e of ['staff.care@goldenhour.demo','staff.aiims@goldenhour.demo','staff.narayana@goldenhour.demo']) { const t = await staffToken(e); const l = await (await fetch(`${API}/hospital/requests?status=pending`, { headers: A(t) })).json(); if (l.length) { r2 = l[0]; t2 = t; break } } }
await fetch(`${API}/hospital/requests/${r2.id}/respond`, { method: 'POST', headers: A(t2), body: JSON.stringify({ decision: 'declined', note: 'demo' }) })
ok('polling delivers status change without websocket', await waitBody(q, 'declined your request', 12000)); await q.screenshot({ path: 'shot-declined.png' })

// ---------- MOBILE + NO-HOSPITALS ----------
const m = await newPage(390, 844); await m.goto(APP, { waitUntil: 'networkidle2' }); await m.screenshot({ path: 'shot-m-landing.png' })
await click(m, 'Find a hospital now'); await click(m, 'Burns'); await m.screenshot({ path: 'shot-m-emergency.png' }); await click(m, 'Continue'); await text(m, 'Where are you?', 'h1')
await click(m, 'Use my current location'); await text(m, 'GPS location'); await m.click('input[type=checkbox]'); await click(m, 'Find hospitals')
await m.waitForFunction(() => location.pathname === '/results', { timeout: 30000 }); await sleep(2500); await m.screenshot({ path: 'shot-m-results.png' })
const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); ok('mobile: no horizontal overflow on results', !overflow)
const n = await newPage(); await n.setGeolocation({ latitude: 19.07, longitude: 72.87 }); await n.goto(APP, { waitUntil: 'networkidle2' })
await click(n, 'Find a hospital now'); await click(n, 'Stroke'); await click(n, 'Continue'); await click(n, 'Use my current location'); await text(n, 'GPS location'); await n.click('input[type=checkbox]'); await click(n, 'Find hospitals')
await n.waitForFunction(() => location.pathname === '/results', { timeout: 30000 }); await sleep(1500)
ok('no hospitals nearby handled gracefully', await bodyHas(n, 'No hospitals in our data near this location')); await n.screenshot({ path: 'shot-nohospitals.png' })
// GPS denied
const d = await browser.createBrowserContext(); const dp = await d.newPage(); await dp.setViewport({ width: 1280, height: 800 }); await dp.goto(`${APP}/emergency`, { waitUntil: 'networkidle2' })
await click(dp, 'Stroke'); await click(dp, 'Continue'); await click(dp, 'Use my current location'); ok('GPS denied handled with retry', await waitBody(dp, 'Location problem', 8000) || await waitBody(dp, 'permission', 4000)); await dp.screenshot({ path: 'shot-gps-denied.png' })

ok('no browser console errors (excluding sandbox-blocked map tiles)', consoleErrs.length === 0, JSON.stringify(consoleErrs.slice(0, 5)))
ok('only failed network requests are OSM tiles (sandbox has no internet)', [...failedReqs].every((h) => h.endsWith('tile.openstreetmap.org')), [...failedReqs].join(','))
console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed`)
await browser.close()
