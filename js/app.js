import { FtmsBike, SimulatedBike, bluetoothApi } from './ftms.js?v=24';
import { PROGRAMS, PHASE_TYPES, FREE_RIDE, findProgram, buildPlan, planSeconds, phaseAt, fmtTime } from './programs.js?v=24';
import { icon } from './icons.js?v=24';
import { encodeFit } from './fit.js?v=24';
import { SUGGESTED_VIDEOS, parseYouTubeId, RideVideo } from './video.js?v=24';
import { store } from './store.js?v=24';

const app = document.getElementById('app');
// Release number, taken from the ?v= query index.html loads this file with.
const APP_VERSION = new URL(import.meta.url).searchParams.get('v') || 'dev';
const settings = store.settings;

const state = {
  screen: 'connect',
  bike: null,
  bikeStatus: 'idle', // idle | connecting | connected | error
  error: '',
  data: {},
  programId: settings.programId,
  minutes: settings.minutes,
  level: settings.level,
  sound: settings.sound,
  ride: null,
  lastRide: null,
};

let overlay = null;
let video = null;
let overlayReturnFocus = null;

// Screen reader announcements. The live region is separate from #app, which re-renders every second during a ride.
function announce(message) {
  const el = document.getElementById('sr-live');
  if (el) el.textContent = message;
}

// ---------- error handling ----------
// Nothing the app does may leave a blank or "undefined" screen. Errors are logged,
// shown as a short notice and the current screen (or ride) keeps running.
let toastTimer = 0;
function reportError(err, context = '') {
  console.error('kadenz:', context, err);
  const msg = err?.message || String(err ?? 'Unbekannter Fehler');
  showToast(`${context ? `${context}: ` : ''}${msg}`);
}

function showToast(text) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'alert');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}

function errorScreen(err) {
  const riding = state.ride && !state.ride.finished;
  return `
  <div class="topbar">${wordmark()}</div>
  <div class="hero" style="background:var(--rose)">
    <h1 style="font-size:30px;line-height:1.05">Hier ist etwas schiefgelaufen</h1>
    <p style="margin:8px 0 0;font-size:15px;font-weight:600;line-height:1.35">${riding ? 'Dein Training läuft im Hintergrund weiter. ' : ''}Versuch es noch einmal oder lade die App neu.</p>
  </div>
  <div class="card"><span class="label">Fehler · Version ${esc(APP_VERSION)}</span><p style="margin:4px 0 0;font-size:14px;line-height:1.4;overflow-wrap:anywhere">${esc(err?.message || err)}</p></div>
  <div class="push" style="display:flex;flex-direction:column;gap:10px">
    ${riding ? `<button type="button" class="btn primary cta" data-act="go" data-arg="workout">${icon('bike')}Zurück zum Training</button>` : `<button type="button" class="btn primary cta" data-act="go" data-arg="home">${icon('home')}Zur Startseite</button>`}
    <button type="button" class="btn" data-act="reload">${icon('refresh')}App neu laden</button>
  </div>`;
}

window.addEventListener('error', (e) => reportError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => reportError(e.reason));

// ---------- updates ----------
// Bluefy and other in-app browsers keep a page alive for days and may serve old
// files. Compare the running release with version.json and offer a reload.
let updateShown = false;
let pendingUpdate = null;

async function checkForUpdate() {
  if (APP_VERSION === 'dev' || updateShown) return;
  try {
    const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { version } = await res.json();
    if (version && String(version) !== APP_VERSION) showUpdate(String(version));
  } catch { /* offline or no version file: keep running */ }
}

function showUpdate(version) {
  // Never interrupt a ride; offer the update once it is over.
  if (state.ride && !state.ride.finished) { pendingUpdate = version; return; }
  updateShown = true;
  const el = document.createElement('div');
  el.className = 'update';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>Neue Version ${esc(version)} verfügbar</span><button type="button">${icon('refresh', 'sm')}Neu laden</button>`;
  el.querySelector('button').addEventListener('click', hardReload);
  document.body.appendChild(el);
}

// Reload with a fresh URL so no cache layer can hand back the old index.html.
function hardReload() {
  const url = new URL(location.href);
  url.searchParams.set('r', Date.now().toString(36));
  location.replace(url.toString());
}

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (ts) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(ts).map((x) => [x.type, x.value]));
  return `${p.weekday.replace('.', '')}, ${p.day}. ${p.month.replace('.', '')}`;
};
const de = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
const pct = (rpm) => Math.max(0, Math.min(100, ((rpm - 50) / 80) * 100));
const FEATURE_LABELS = {
  cadence: 'Trittfrequenz', totalDistance: 'Distanz', resistance: 'Widerstand', power: 'Leistung',
  expendedEnergy: 'Kalorien', heartRate: 'Puls', avgSpeed: 'Tempo', elapsedTime: 'Zeit',
};

// Phone in landscape: too low for the tablet layout, too wide for the portrait one.
const isCompact = () => window.innerWidth > window.innerHeight && window.innerHeight <= 600;
const isWide = () => window.innerWidth >= 900 && window.innerWidth > window.innerHeight && !isCompact();

// Flood: during a ride the whole screen shows the state.
const FLOOD = { zone: '#c8f53c', slow: '#7db4ff', fast: '#ff9f5a', pause: '#ecede7', idle: '#ecede7' };
const BG = '#0b0c0a';
function setFlood(color) {
  document.body.classList.toggle('flood', !!color);
  if (color) document.body.style.setProperty('--flood', color);
  else document.body.style.removeProperty('--flood');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color || BG);
}
const allVideos = () => [...(store.settings.customVideos || []), ...SUGGESTED_VIDEOS];
const selectedVideo = () => allVideos().find((v) => v.id === store.settings.videoId) || null;
const wordmark = (size = 24) => `<span class="brand" style="font-size:${size}px">kadenz<span class="dot">.</span></span>`;

const chartY = (c) => 70 - ((Math.max(50, Math.min(120, c)) - 50) / 70) * 70;

function profileBars(program, minutes, level, height = 30, color = '#0b0c0a') {
  const plan = buildPlan(program, minutes, level);
  return plan.map((p) => `<span style="flex-grow:${p.seconds};height:${Math.round(height * 0.27 + ((p.hi - 55) / 75) * height * 0.73)}px;background:${color}"></span>`).join('');
}

function clearScreen() {
  closeOverlay();
  if (video) {
    if (state.ride) state.ride.videoTime = video.time;
    video.destroy();
    video = null;
  }
  setFlood(null);
  clearInterval(state.logTimer);
  app.classList.remove('wide', 'compact');
}

// The chart is stretched non-uniformly, so rounded corners need per-axis radii.
function roundBands() {
  const svg = document.getElementById('w-chart');
  const { width, height } = svg.getBoundingClientRect();
  if (!width || !height) return;
  const r = app.classList.contains('wide') ? 6 : 4;
  const rx = (r * svg.viewBox.baseVal.width) / width;
  const ry = (r * svg.viewBox.baseVal.height) / height;
  svg.querySelectorAll('[data-band]').forEach((b) => { b.setAttribute('rx', rx.toFixed(2)); b.setAttribute('ry', ry.toFixed(2)); });
}

function go(screen) {
  state.screen = screen;
  render();
  window.scrollTo(0, 0);
}

function persist() {
  store.saveSettings({ programId: state.programId, minutes: state.minutes, level: state.level, sound: state.sound });
}

// ---------- sound & wake lock ----------
let audio = null;
function beep(freq = 660, ms = 120) {
  if (!state.sound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + ms / 1000);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + ms / 1000 + 0.02);
  } catch { /* audio unavailable */ }
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* not supported or denied */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.ride && !state.ride.finished) keepAwake(true);
  else checkForUpdate();
});

// ---------- bike ----------
async function connectBike(demo = false) {
  if (state.bike) { state.bike.disconnect(); state.bike = null; }
  const bike = demo ? new SimulatedBike() : new FtmsBike({ diagnostics: !!store.settings.diagnostics });
  state.cad = { value: 0, at: 0, gaps: [] };
  state.bikeStatus = 'connecting';
  state.error = '';
  render();
  try {
    await bike.connect();
    state.bike = bike;
    state.demo = demo;
    state.bikeStatus = 'connected';
    bike.addEventListener('data', (e) => onData(e.detail));
    bike.addEventListener('disconnect', onDisconnect);
    announce('Rad verbunden');
  } catch (err) {
    state.bikeStatus = 'error';
    state.error = err?.name === 'NotFoundError' ? 'Kein Gerät ausgewählt.' : (err?.message === 'no-bluetooth'
      ? 'Dieser Browser unterstützt kein Bluetooth.' : `Verbindung fehlgeschlagen: ${err?.message || err}`);
    announce(state.error);
  }
  if (state.screen === 'connect' || state.screen === 'workout') render();
}

// Cadence is held between packets. Bikes differ a lot here: some notify every
// second, others (like the MERACH S26S seen through Bluefy) only every few
// seconds, or send cadence 0 / no cadence in between. So the last cadence > 0 is
// kept for a window that adapts to how often the bike actually reports one:
// 2.5 × the typical gap, at least 4 s, at most 20 s (20 s until the first gap is
// known). Only after that window
// without any cadence > 0 does the app treat the rider as standing still.
const HOLD_MIN_MS = 4000;
const HOLD_MAX_MS = 20000;
const median = (xs) => { const v = [...xs].sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
function holdWindow() {
  const gaps = state.cad?.gaps || [];
  // Until the rhythm is known (right after connecting), be generous instead of pausing early.
  if (!gaps.length) return HOLD_MAX_MS;
  const typical = Math.max(median(gaps), state.bike?.typicalInterval?.() || 1000);
  return Math.min(HOLD_MAX_MS, Math.max(HOLD_MIN_MS, typical * 2.5));
}
const hasLiveCadence = () => !!state.bike && !!state.cad?.at && Date.now() - state.cad.at < holdWindow();
const liveCadence = () => (hasLiveCadence() ? Math.round(state.cad.value) : 0);
const liveSpeed = (cad) => {
  if (!hasLiveCadence()) return 0;
  const sp = state.data.speed;
  return sp > 0 ? sp : cad * 0.3;
};

function onData(d) {
  state.data = { ...state.data, ...d };
  state.dataAt = Date.now();
  if (Number.isFinite(d.cadence) && d.cadence > 0) {
    const now = Date.now();
    const c = state.cad || (state.cad = { value: 0, at: 0, gaps: [] });
    // Gaps over 30 s are breaks, not the bike's reporting rhythm.
    if (c.at && now - c.at < 30000) { c.gaps.push(now - c.at); if (c.gaps.length > 12) c.gaps.shift(); }
    c.value = d.cadence;
    c.at = now;
  } else if (d.exact && d.cadence === 0 && state.cad) {
    // Counted crank turns are reliable: no turn means standing still, no need to wait.
    state.cad.at = 0;
  }
  if (state.screen === 'log') updateLog();
}

function onDisconnect() {
  state.bikeStatus = 'idle';
  state.data = {};
  state.cad = { value: 0, at: 0, gaps: [] };
  if (state.ride && !state.ride.finished) {
    state.ride.lost = true;
    announce('Verbindung zum Rad verloren');
    if (state.screen === 'workout') updateWorkout();
  } else if (state.screen === 'home') {
    render();
  }
}

// ---------- ride ----------
function startRide(programId) {
  const program = findProgram(programId);
  const plan = buildPlan(program, state.minutes, state.level);
  state.ride = {
    id: `r${Date.now()}`,
    program,
    plan,
    total: planSeconds(plan),
    started: false,
    startedAt: 0,
    t: 0,
    paused: false,
    auto: false,
    idle: 0,
    pauseSeconds: 0,
    distance: 0,
    distBase: null,
    kcal: 0,
    kcalBase: null,
    samples: [],
    history: [],
    phaseStats: plan.map(() => ({ inZone: 0, total: 0, sum: 0 })),
    inZone: 0,
    lastPhase: -1,
    finished: false,
    lost: false,
  };
  keepAwake(true);
  go('workout');
  clearInterval(state.timer);
  state.timer = setInterval(tick, 1000);
}

function currentPhase(ride) {
  if (!ride.plan.length) return null;
  return ride.plan[phaseAt(ride.plan, ride.t)];
}

// The ride loop must survive any single failing step, otherwise time and data stop.
function tick() {
  try {
    step();
  } catch (err) {
    reportError(err, 'Training');
  }
}

function step() {
  const ride = state.ride;
  if (!ride || ride.finished) return;
  const d = state.data;
  const cad = liveCadence();
  const phase = currentPhase(ride);

  if (state.bike instanceof SimulatedBike) {
    state.bike.setTarget(phase ? (phase.lo + phase.hi) / 2 : 85);
    state.bike.setResting(ride.paused && !ride.auto);
  }

  if (!ride.started) {
    if (cad > 0) { ride.started = true; ride.startedAt = Date.now(); }
    updateWorkout();
    return;
  }

  if (ride.paused && !ride.auto) { ride.pauseSeconds++; updatePauseOverlay(); return; }

  if (cad <= 0) {
    // liveCadence() already waited out the hold window, so two more seconds are enough.
    ride.idle++;
    if (ride.idle >= 2 && !ride.paused) { ride.paused = true; ride.auto = true; ride.pauseSeconds = 0; openPause(); }
    if (ride.paused) { ride.pauseSeconds++; updatePauseOverlay(); return; }
  } else {
    ride.idle = 0;
    if (ride.paused && ride.auto) { ride.paused = false; ride.auto = false; closeOverlay(); }
  }

  // advance one moving second
  ride.t++;
  const speed = liveSpeed(cad);
  if (d.distance != null) {
    if (ride.distBase == null || d.distance < ride.distBase) ride.distBase = d.distance - ride.distance;
    ride.distance = d.distance - ride.distBase;
  } else {
    ride.distance += speed / 3.6;
  }
  if (d.kcal != null) {
    if (ride.kcalBase == null || d.kcal < ride.kcalBase) ride.kcalBase = d.kcal - ride.kcal;
    ride.kcal = d.kcal - ride.kcalBase;
  } else {
    ride.kcal += d.power ? d.power / 4184 / 0.24 : cad / 520;
  }
  ride.samples.push({ ts: Date.now(), cadence: cad, speed, power: d.power ?? null, distance: Math.round(ride.distance) });
  if (ride.t % 5 === 0) ride.history.push([ride.t, cad]);

  if (phase) {
    const i = ride.plan.indexOf(phase);
    const st = ride.phaseStats[i];
    st.total++;
    st.sum += cad;
    if (cad >= phase.lo && cad <= phase.hi) { st.inZone++; ride.inZone++; }
    const left = phase.end - ride.t;
    if (left > 0 && left <= 3 && i < ride.plan.length - 1) beep(660, 110);
    if (i !== ride.lastPhase) {
      if (ride.lastPhase !== -1) { beep(990, 260); navigator.vibrate?.(200); }
      announce(`Phase ${i + 1}: ${phase.name}, Ziel ${phase.lo} bis ${phase.hi}`);
      ride.lastPhase = i;
    }
    if (ride.t >= ride.total) { finishRide(); return; }
  }
  updateWorkout();
}

function togglePause() {
  const ride = state.ride;
  if (!ride) return;
  if (ride.paused) {
    ride.paused = false; ride.auto = false; ride.idle = 0;
    closeOverlay();
  } else {
    ride.paused = true; ride.auto = false; ride.pauseSeconds = 0;
    openPause();
  }
  updateWorkout();
}

function summarize(ride) {
  const moving = ride.samples.filter((s) => s.cadence > 0);
  const avg = moving.length ? moving.reduce((a, s) => a + s.cadence, 0) / moving.length : 0;
  const max = ride.samples.reduce((a, s) => Math.max(a, s.cadence), 0);
  return {
    id: ride.id,
    date: ride.startedAt || Date.now(),
    programId: ride.program.id,
    title: ride.program.title,
    seconds: ride.t,
    distance: Math.round(ride.distance),
    kcal: Math.round(ride.kcal),
    avgCadence: Math.round(avg),
    maxCadence: Math.round(max),
    inZonePct: ride.plan.length && ride.t ? Math.round((ride.inZone / ride.t) * 100) : null,
    plan: ride.plan.map((p) => ({ type: p.type, name: p.name, color: p.color, lo: p.lo, hi: p.hi, start: p.start, end: p.end })),
    phaseStats: ride.phaseStats,
    history: ride.history,
  };
}

function finishRide() {
  const ride = state.ride;
  if (!ride || ride.finished) return;
  ride.finished = true;
  clearInterval(state.timer);
  keepAwake(false);
  closeOverlay();
  if (state.bike instanceof SimulatedBike) state.bike.setResting(true);
  if (ride.t < 10) { state.ride = null; go('home'); return; }
  const summary = summarize(ride);
  summary.previousBest = store.bestInZone(summary.programId, summary.id);
  store.addRide(summary, ride.samples);
  state.lastRide = summary;
  state.summaryFrom = null;
  state.ride = null;
  beep(990, 160); setTimeout(() => beep(1320, 260), 180);
  go('end');
  if (pendingUpdate) showUpdate(pendingUpdate);
}

function downloadFit(summary) {
  const samples = store.samplesFor(summary.id);
  if (!samples?.length) { alert('Für diese Fahrt sind keine Messwerte mehr gespeichert.'); return; }
  const bytes = encodeFit({
    startedAt: summary.date, samples, movingSeconds: summary.seconds, distance: summary.distance,
    kcal: summary.kcal, avgCadence: summary.avgCadence, maxCadence: summary.maxCadence,
  });
  const blob = new Blob([bytes], { type: 'application/vnd.ant.fit' });
  const a = document.createElement('a');
  const d = new Date(summary.date);
  a.href = URL.createObjectURL(blob);
  a.download = `kadenz-${d.toISOString().slice(0, 16).replace(/[:T]/g, '-')}.fit`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- screens ----------
function statusChip() {
  if (state.bikeStatus === 'connected') {
    return `<button type="button" class="chip chip-status" data-act="go" data-arg="connect">${icon('bluetooth', 'sm')}<span class="chip-text">${esc(state.demo ? 'Demo-Rad' : state.bike.name)} verbunden</span></button>`;
  }
  return `<button type="button" class="chip" data-act="go" data-arg="connect" style="background:#f49a9a">${icon('bluetooth', 'sm')}Nicht verbunden</button>`;
}

function connectCard(st, feats) {
  const connected = st === 'connected';
  const api = !!bluetoothApi();
  const action = connected
    ? `<button type="button" class="link-btn" data-act="disconnect">${icon('appOff', 'sm')}Trennen</button>`
    : st === 'error' ? `<button type="button" class="link-btn" data-act="connect">${icon('refresh', 'sm')}Neu suchen</button>` : '';
  let body;
  if (connected) {
    body = `
    <div class="device">
      <div class="bubble" style="background:var(--lime);color:var(--dark)">${icon('bluetooth')}</div>
      <div style="flex:1;min-width:0"><div style="font-size:17px;font-weight:800">${esc(state.bike.name)}</div>
      <div class="label">${state.demo ? 'Simuliertes Rad' : 'Fitness Machine (FTMS)'}</div></div>
    </div>
    ${feats.length ? `<div class="features">${feats.map((f) => `<span class="feature">${icon('check', 'sm')}${esc(f)}</span>`).join('')}</div>` : ''}`;
  } else if (st === 'connecting') {
    body = `
    <div class="searching">${icon('loader', 'spin')}Suche Fitnessgeräte in der Nähe …</div>
    <div class="btn sm tonal" role="status">${icon('loader', 'sm spin')}Verbinde …</div>`;
  } else {
    body = `
    <button type="button" class="btn primary sm" data-act="connect" ${api ? '' : 'disabled'}>${icon('plug')}Rad suchen &amp; verbinden</button>
    <button type="button" class="btn sm tonal" data-act="demo">Ohne Rad ausprobieren (Demo)</button>`;
  }
  return `
  <div class="card devices">
    <div class="card-head"><span>${connected ? 'Verbundenes Gerät' : 'Dein Rad'}</span>${action}</div>
    ${body}
  </div>`;
}

function screenConnect() {
  const api = !!bluetoothApi();
  const st = state.bikeStatus;
  const connected = st === 'connected';
  const title = connected ? 'Verbunden' : st === 'connecting' ? 'Verbinde …' : 'Rad verbinden';
  const sub = connected
    ? `${esc(state.bike.name)} liefert Live-Werte. Los geht’s.`
    : st === 'connecting' ? 'Wähle dein Rad im Dialog aus.' : 'Tritt kurz an und halte das Handy in der Nähe.';
  const feats = connected
    ? state.bike.features.map((f) => FEATURE_LABELS[f]).filter(Boolean).concat(state.bike.firmware ? [`Firmware ${state.bike.firmware}`] : [])
    : [];

  return `
  <div class="topbar">
    ${wordmark()}
    <span class="label mono" style="font-size:12px">SCHRITT 1 / 2</span>
  </div>
  <div style="padding:22px 4px 6px;position:relative">
    ${st === 'connecting' ? '<div class="ping" style="right:-30px;top:-20px"></div><div class="ping two" style="right:-30px;top:-20px"></div>' : ''}
    <h1 style="font-size:56px;line-height:.92;position:relative">${title.replace(' ', '<br>')}</h1>
    <p style="margin:12px 0 0;font-size:16px;line-height:1.45;color:var(--muted)">${sub}</p>
  </div>
  ${!api && !connected ? `
  <div class="card" style="display:flex;flex-direction:column;gap:8px">
    <b style="font-size:16px">Bluetooth ist in diesem Browser nicht verfügbar</b>
    <span class="label" style="font-size:14px;line-height:1.4">Nutze Chrome oder Edge auf Mac, Windows oder Android. Auf dem iPhone/iPad: Safari mit der Erweiterung „WebBLE“ oder den Browser „Bluefy“.</span>
  </div>` : ''}
  ${connectCard(st, feats)}
  ${state.error ? `<div class="banner">${icon('info')}<span>${esc(state.error)}</span></div>` : ''}
  <div class="tips">
    <span><b class="mono" style="color:var(--lime)">01</b>Kurz antreten, dann wacht das Rad auf</span>
    <span><b class="mono" style="color:var(--lime)">02</b>Merach-App schließen – nur eine Verbindung</span>
    <span><b class="mono" style="color:var(--lime)">03</b>iPhone: Bluefy oder Safari mit WebBLE</span>
  </div>
  <div class="card diag">
    <label class="diag-row"><input type="checkbox" data-act="diagnostics" ${store.settings.diagnostics ? 'checked' : ''}>
      <span><b>Diagnose-Modus</b><br><span class="label">Schreibt beim nächsten Verbinden alle Bluetooth-Pakete mit – auch die Merach-eigenen Kanäle.</span></span></label>
    <button type="button" class="link-btn" data-act="go" data-arg="log">${icon('activity', 'sm')}Bluetooth-Protokoll ansehen</button>
  </div>
  <p class="app-version">Version ${esc(APP_VERSION)}</p>
  <div class="push">
    ${connected
      ? `<button type="button" class="btn primary cta" data-act="go" data-arg="home" style="width:100%">${icon('play')}Weiter zu den Programmen</button>`
      : '<button type="button" class="btn cta" disabled style="width:100%">Erst das Rad verbinden</button>'}
  </div>`;
}

function screenHome() {
  const last = store.rides[0];
  const mains = PROGRAMS.filter((p) => ['int30', 'pyr40', 'base45'].includes(p.id));
  if (!mains.some((p) => p.id === state.programId)) state.programId = 'int30';
  const sel = findProgram(state.programId);
  const tint = { int30: 'var(--lime)', pyr40: 'var(--orange)', base45: 'var(--blue)' };
  return `
  <div class="topbar">
    ${wordmark()}
    ${statusChip()}
  </div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;padding:14px 4px 4px">
    <h1 style="font-size:52px;line-height:.92">Heute</h1>
    <button type="button" class="chip" style="background:transparent;color:var(--ink)" data-act="go" data-arg="modes">${icon('grid', 'sm')}Alle Modi</button>
  </div>
  <div style="display:flex;flex-direction:column;gap:10px">
    ${mains.map((p) => `
      <button type="button" class="program" style="background:${tint[p.id]}" aria-pressed="${p.id === state.programId}" data-act="pick" data-arg="${p.id}">
        <span class="program-head">
          <span style="display:flex;flex-direction:column;text-align:left;gap:6px">
            <span class="program-title">${esc(p.title)}</span>
            <span class="label">${p.baseMinutes} min · ${esc(p.meta)}</span>
          </span>${icon(p.id === state.programId ? 'check' : 'chevronRight')}
        </span>
        <span class="profile">${profileBars(p, p.baseMinutes, 1)}</span>
      </button>`).join('')}
  </div>
  ${last ? `<button type="button" class="last-link" data-act="go" data-arg="history" style="justify-content:space-between;width:100%;padding:12px 4px 0;border-top:1px solid var(--track);margin-top:6px">
    <span style="text-align:left"><span class="label" style="display:block">Letzte Fahrt · ${fmtDate(last.date)}</span><b style="font-size:19px;font-weight:900">${esc(last.title)} · ${last.inZonePct != null ? `${last.inZonePct} % im Ziel` : `Ø ${last.avgCadence} rpm`}</b></span>${icon('chevronRight')}</button>` : ''}
  <button type="button" class="btn primary cta push" data-act="detail" data-arg="${sel.id}">${icon('play')}${esc(sel.title)} anpassen &amp; starten</button>`;
}

function screenModes() {
  const tile = (act, arg, bubble, ic, title, text, opts = '') => `
    <button type="button" class="tile ${opts}" ${act ? `data-act="${act}" data-arg="${arg}"` : 'aria-disabled="true"'}>
      <span class="bubble" style="background:${bubble}">${icon(ic, '', 'style="color:#0b0c0a"')}</span>
      <b>${title}</b><small>${text}</small>
    </button>`;
  return `
  <div class="topbar">
    <button type="button" class="icon-btn" data-act="go" data-arg="home" aria-label="Zurück">${icon('chevronLeft')}</button>
    <span class="label" style="font-size:15px">Alle Modi</span>
    <span style="width:44px"></span>
  </div>
  <h1 style="font-size:44px;line-height:.95;margin:10px 4px 6px">Wie willst du<br>heute fahren?</h1>
  <div class="tiles">
    ${tile('go', 'home', 'var(--lime)', 'chartBar', 'Programme', 'Intervalle, Pyramide, Grundlage')}
    ${tile('free', '', 'var(--teal)', 'bike', 'Frei fahren', 'Ohne Vorgabe, nur Live-Werte')}
    ${tile('detail', 'tabata', 'var(--rose)', 'stopwatch', 'Tabata', '20 s über 110 rpm, 10 s locker')}
    ${tile('detail', 'ladder', 'var(--amber)', 'stairs', 'Kadenz-Treppe', 'Alle 3 min +5 rpm, bis du aufgibst')}
    ${tile('', '', 'var(--blue)', 'flag', 'Ziel', 'Distanz oder Kalorien · bald')}
    ${tile('', '', 'var(--violet)', 'ghost', 'Gegen dich', 'Bestfahrt als Geist · bald')}
    ${tile('', '', 'var(--teal)', 'music', 'Musik-Takt', 'Ziel-rpm nach BPM · bald')}
    ${tile('', '', 'var(--ink)', 'adjustments', 'Eigenes Programm', 'Phasen selbst bauen · bald', 'dark')}
  </div>`;
}

function screenDetail() {
  const program = findProgram(state.programId);
  const minutes = program.scalable ? state.minutes : program.baseMinutes;
  const plan = buildPlan(program, minutes, state.level);
  const total = planSeconds(plan);
  const sprints = plan.filter((p) => p.type === 'sprint').length;
  const maxRpm = plan.reduce((a, p) => Math.max(a, p.hi), 0);
  return `
  <div class="topbar">
    <button type="button" class="icon-btn" data-act="go" data-arg="home" aria-label="Zurück">${icon('chevronLeft')}</button>
    <span class="label" style="font-size:15px">Programm anpassen</span>
    <span style="width:44px"></span>
  </div>
  <div class="hero" style="background:transparent;padding:10px 4px 6px;display:flex;justify-content:space-between;align-items:flex-end">
    <div>
      <div style="font-size:30px;font-weight:900;letter-spacing:-.03em">${esc(program.title)}</div>
      <div class="num" id="d-min" style="font-size:96px;font-weight:900;line-height:.85;letter-spacing:-.06em">${Math.round(total / 60)}<span style="font-size:26px;letter-spacing:-.01em"> min</span></div>
    </div>
    <div style="text-align:right;font-size:14px;font-weight:600;line-height:1.35">${plan.length} Phasen<br>${sprints} Sprints<br>bis ${maxRpm} rpm</div>
  </div>
  <div class="card">
    ${program.scalable ? `
    <label for="dur" style="display:flex;justify-content:space-between;align-items:center;font-size:15px;font-weight:600">
      <span style="display:inline-flex;align-items:center;gap:6px">${icon('clock')}Dauer</span><b class="num">${minutes} min</b>
    </label>
    <input id="dur" type="range" min="15" max="60" step="5" value="${minutes}" data-input="minutes">
    <div class="ticks" style="margin-top:0"><span>15</span><span>30</span><span>45</span><span>60</span></div>` : `
    <div style="display:flex;align-items:center;gap:6px;font-size:15px;font-weight:600">${icon('clock')}Feste Dauer: ${fmtTime(total)} min</div>`}
    <div style="margin-top:12px;display:inline-flex;align-items:center;gap:6px;font-size:15px;font-weight:600">${icon('bolt')}Intensität</div>
    <div class="segmented" role="radiogroup" aria-label="Intensität" style="margin-top:8px">
      ${['Leicht', 'Normal', 'Hart'].map((l, i) => `<button type="button" role="radio" aria-checked="${i === state.level}" data-act="level" data-arg="${i}">${l}</button>`).join('')}
    </div>
  </div>
  <button type="button" class="card video-row" data-act="go" data-arg="videos">
    ${icon('video')}<span style="flex:1;min-width:0;text-align:left"><span class="label" style="display:block">Video neben deinen Werten</span>
    <b class="video-row-title">${esc(selectedVideo()?.title || 'Ohne Video')}</b></span>${icon('chevronRight')}
  </button>
  <div class="card">
    <div class="profile" style="height:44px">${profileBars(program, minutes, state.level, 44)}</div>
    <div class="phase-row label" style="margin-top:10px;height:20px"><span>Phase</span><span class="cols"><span style="width:44px">Zeit</span><span style="width:76px">Ziel rpm</span><span style="width:40px">Knopf</span></span></div>
    <div class="phase-list">
      ${plan.map((p) => `<div class="phase-row num"><span>${p.name}</span>
        <span class="cols"><span class="mono" style="width:44px;font-size:13px">${fmtTime(p.seconds)}</span><b class="mono" style="width:76px;text-align:right;font-size:13px;white-space:nowrap">${p.lo}–${p.hi}</b><span class="muted mono" style="width:40px">W ${p.knob}</span></span></div>`).join('')}
    </div>
  </div>
  <button type="button" class="btn primary cta push" data-act="start" data-arg="${program.id}">${icon('play')}${total % 60 ? fmtTime(total) : Math.round(total / 60)} min starten</button>`;
}

function screenWorkout() {
  const ride = state.ride;
  const free = !ride.plan.length;
  const W = free ? 1800 : ride.total;
  const bands = ride.plan.map((p, i) => {
    const y1 = 70 - ((p.hi - 50) / 70) * 70;
    const y2 = 70 - ((p.lo - 50) / 70) * 70;
    return `<rect data-band="${i}" x="${p.start}" y="${y1.toFixed(1)}" width="${Math.max(1, p.seconds - W * 0.004)}" height="${(y2 - y1).toFixed(1)}" fill="#0b0c0a" opacity="0.15"/>`;
  }).join('');
  const wide = isWide();
  const compact = isCompact();
  app.classList.toggle('wide', wide);
  app.classList.toggle('compact', compact);
  const vid = selectedVideo();
  const chartCard = `
      <div class="chart-card">
        <div class="chart-head">
          <span class="chart-title" id="w-next"></span>
        </div>
        <div class="chart-wrap">
          <svg class="chart" id="w-chart" viewBox="0 0 ${W} 70" preserveAspectRatio="none" role="img" aria-label="Bisheriger Verlauf der Trittfrequenz">
            ${bands}
            <polyline id="w-line" fill="none" stroke="#0b0c0a" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round" points=""/>
            <line id="w-now" x1="0" x2="0" y1="0" y2="70" stroke="#ffffff" stroke-width="2" vector-effect="non-scaling-stroke"/>
          </svg>
          <i class="now-dot" id="w-dot" hidden></i>
        </div>
      </div>`;
  return `
  <div class="workout ${wide ? 'wide' : ''} ${compact ? 'compact' : ''} ${vid ? 'video' : ''}">
    ${vid ? `<div class="w-video"><div class="w-video-frame"><div id="w-yt"></div></div>
      <div class="w-video-bar"><span class="w-video-title">${icon('video', 'sm')}${esc(vid.title)}</span><span class="mono" id="w-video-note">Video folgt der Trittfrequenz</span></div>
      ${chartCard}</div>` : ''}
    <div class="topbar w-top">
      <span class="w-title">${wide ? wordmark(26) : icon('bluetooth')}<span class="w-prog">${esc(ride.program.title)}</span></span>
      <span class="w-meta">
        <button type="button" class="icon-btn" data-act="sound" aria-label="Ton an/aus" id="w-sound">${icon(state.sound ? 'volume' : 'volumeOff')}</button>
        ${wide ? `<span class="w-bike">${icon('bluetooth')}${esc(state.demo ? 'Demo' : state.bike?.name ?? '')}</span>` : ''}
        <span class="num w-time mono"><span id="w-elapsed">0:00</span>${free ? '' : `<span class="w-total"> / ${fmtTime(ride.total)}</span>`}</span>
      </span>
    </div>
    <div class="hero w-hero" id="w-hero">
      <div class="w-phase-line">
        <span id="w-phase">Bereit</span>
        <span class="w-left-wrap" id="w-left-wrap">${free ? '' : 'noch <b class="num mono w-left" id="w-left">0:00</b>'}</span>
      </div>
      ${free ? '' : '<div class="w-progress"><i id="w-prog-bar"></i></div>'}
      <div class="w-state" id="w-state" style="margin-top:22px">Tritt los, um zu starten</div>
      <div class="w-rpm num" id="w-rpm">0</div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:12px">
        <div class="w-target">Ziel <b class="num" id="w-target" style="display:inline;font-size:inherit">${free ? 'frei' : '–'}</b>${free ? '' : ' rpm'}</div>
        <div class="w-hint" id="w-hint"></div>
      </div>
    </div>
    <div class="w-side">
      <div id="w-banner"></div>
      <div class="gauge-card">
        <div class="gauge" role="img" id="w-gauge" aria-label="Trittfrequenz">
          <div class="band" id="w-band" style="${free ? 'display:none' : ''}"></div>
          <div class="needle" id="w-needle" style="left:0%"></div>
        </div>
        <div class="ticks num"><span>50</span><span>70</span><span>90</span><span>110</span><span>130</span></div>
      </div>
      ${vid ? '' : chartCard}
      <div class="metrics num">
        <div><span class="m-label">${icon('gauge')}<small>km/h</small></span><b id="w-speed">0,0</b></div>
        <div><span class="m-label">${icon('route')}<small>km</small></span><b id="w-dist">0,00</b></div>
        <div><span class="m-label">${icon('flame')}<small>kcal</small></span><b id="w-kcal">0</b></div>
      </div>
      <div class="row2 push">
        <button type="button" class="btn" data-act="finish">${icon('stop')}Beenden</button>
        <button type="button" class="btn primary" data-act="pause" id="w-pause">${icon('pause')}Pause</button>
      </div>
    </div>
  </div>`;
}

function updateWorkout() {
  const ride = state.ride;
  if (!ride || state.screen !== 'workout') return;
  const $ = (id) => document.getElementById(id);
  const free = !ride.plan.length;
  const cad = liveCadence();
  const phase = currentPhase(ride);
  const i = phase ? ride.plan.indexOf(phase) : -1;
  const next = i >= 0 ? ride.plan[i + 1] : null;
  const inZone = phase && cad >= phase.lo && cad <= phase.hi;

  $('w-elapsed').textContent = fmtTime(ride.t);
  $('w-rpm').textContent = cad;
  $('w-rpm').classList.toggle('long', cad >= 100);
  let flood = FLOOD.zone;
  if (!ride.started || ride.paused) flood = FLOOD.idle;
  else if (phase && cad < phase.lo) flood = FLOOD.slow;
  else if (phase && cad > phase.hi) flood = FLOOD.fast;
  setFlood(flood);
  if (phase) {
    $('w-phase').textContent = `${phase.name} · ${i + 1}/${ride.plan.length}`;
    $('w-left').textContent = fmtTime(phase.end - ride.t);
    $('w-prog-bar').style.width = `${Math.min(100, ((ride.t - phase.start) / Math.max(1, phase.seconds)) * 100)}%`;
    $('w-target').textContent = `${phase.lo}–${phase.hi}`;
    const band = $('w-band');
    band.style.left = `${pct(phase.lo)}%`;
    band.style.width = `${pct(phase.hi) - pct(phase.lo)}%`;
    const left = phase.end - ride.t;
    $('w-next').innerHTML = next
      ? `${left <= 10 ? 'Gleich' : 'Danach'}: ${esc(next.name)} ${next.lo}–${next.hi}${left <= 10 ? ` in ${fmtTime(left)}` : ''}`
      : 'Letzte Phase';
    ride.plan.forEach((p, k) => {
      const r = document.querySelector(`[data-band="${k}"]`);
      if (r) r.setAttribute('opacity', k < i ? 0.35 : k === i ? 0.7 : 0.15);
    });
  } else {
    $('w-phase').textContent = 'Frei fahren';
    $('w-next').textContent = '';
  }
  $('w-gauge').setAttribute('aria-label', `Trittfrequenz ${cad} rpm${phase ? `, Ziel ${phase.lo} bis ${phase.hi}` : ''}`);
  $('w-needle').style.left = `${pct(cad)}%`;

  let label;
  let hint = '';
  if (!ride.started) label = 'Tritt los, um zu starten';
  else if (ride.paused) label = 'Pausiert';
  else if (!phase) label = `${icon('bike')}Frei fahren`;
  else if (inZone) { label = `${icon('check')}Im Ziel`; hint = 'halten'; }
  else if (cad < phase.lo) { label = `${icon('up')}Etwas schneller`; hint = `+${phase.lo - cad} rpm`; }
  else { label = `${icon('down')}Etwas ruhiger`; hint = `−${cad - phase.hi} rpm`; }
  $('w-state').innerHTML = label;
  $('w-hint').textContent = hint;

  const speed = liveSpeed(cad);
  $('w-speed').textContent = de(ride.paused || !ride.started ? 0 : speed);
  $('w-dist').textContent = de(ride.distance / 1000, 2);
  $('w-kcal').textContent = Math.round(ride.kcal);
  $('w-pause').innerHTML = ride.paused && !ride.auto ? `${icon('play')}Weiter` : `${icon('pause')}Pause`;

  const pts = ride.history.map(([t, c]) => `${t},${chartY(c).toFixed(1)}`);
  if (ride.started) pts.push(`${ride.t},${chartY(cad).toFixed(1)}`);
  $('w-line').setAttribute('points', pts.join(' '));
  const span = free && ride.t > 1800 ? ride.t + 60 : (free ? 1800 : ride.total);
  if (free && ride.t > 1800) $('w-chart').setAttribute('viewBox', `0 0 ${span} 70`);
  const dot = $('w-dot');
  dot.hidden = !ride.started;
  dot.style.left = `${(ride.t / span) * 100}%`;
  dot.style.top = `${(chartY(cad) / 70) * 100}%`;
  $('w-now').setAttribute('x1', ride.t);
  $('w-now').setAttribute('x2', ride.t);

  if (video) {
    video.update(cad, phase ? (phase.lo + phase.hi) / 2 : 85, ride.started && !ride.paused);
    const n = $('w-video-note');
    if (n && video.ready && !video.failed && ride.started && !ride.paused) n.textContent = `Video ${String(video.rate).replace('.', ',')}× · folgt der Trittfrequenz`;
  }
  $('w-banner').innerHTML = ride.lost
    ? `<div class="banner">${icon('wifiOff')}<span>Verbindung zum Rad verloren</span><button type="button" data-act="reconnect">Neu verbinden</button></div>`
    : '';

}

// ---------- pause overlay ----------
const FOCUSABLE = 'button, [href], input, [tabindex]:not([tabindex="-1"])';

function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const items = [...overlay.querySelectorAll(FOCUSABLE)].filter((el) => !el.disabled);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

function openPause() {
  closeOverlay();
  video?.update(0, 85, false);
  const ride = state.ride;
  const phase = currentPhase(ride);
  const next = phase ? ride.plan[ride.plan.indexOf(phase) + 1] : null;
  const avg = ride.samples.length ? Math.round(ride.samples.reduce((a, x) => a + x.cadence, 0) / ride.samples.length) : 0;
  const total = ride.plan.length ? ` von ${fmtTime(ride.total)}` : ' gefahren';
  overlayReturnFocus = document.activeElement;
  overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'p-title');
  overlay.innerHTML = `<div class="overlay-inner">
    <div class="topbar"><span style="font-size:15px;font-weight:800">Pausiert seit <b class="num mono" id="p-for">0:00</b></span>
    <span class="num mono" style="font-size:14px">${fmtTime(ride.t)}${total}</span></div>
    <div style="margin-top:auto;padding-top:24px">
      <div class="pause-mark" style="width:64px;height:64px">${icon('pause', '', 'style="width:30px;height:30px"')}</div>
      <p style="margin:18px 0 0;font-size:20px;font-weight:800;line-height:1.25">${ride.auto ? 'Tritt einfach weiter –<br>es geht automatisch weiter.' : 'Durchatmen. Trinken.<br>Weiter, wenn du bereit bist.'}</p>
      <h1 id="p-title" class="p-big">Pause</h1>
    </div>
    ${phase ? `<div class="card" style="display:flex;align-items:center;gap:12px">
      <span style="flex:1;min-width:0"><b style="display:block;font-size:18px;font-weight:900">Phase ${ride.plan.indexOf(phase) + 1} · ${esc(phase.name)}</b>
      <span class="label num" style="font-size:14px">Ziel ${phase.lo}–${phase.hi} rpm · noch ${fmtTime(phase.end - ride.t)}</span></span>
      ${next ? `<span class="label" style="text-align:right">danach<br><b style="color:var(--dark);font-size:16px">${esc(next.name)}</b></span>` : ''}
    </div>` : ''}
    <div class="metrics num" style="text-align:left">
      <div style="align-items:flex-start"><b>${de(ride.distance / 1000, 2)}</b><small>km bisher</small></div>
      <div style="align-items:flex-start"><b>${avg}</b><small>Ø rpm</small></div>
      <div style="align-items:flex-start"><b>${ride.plan.length && ride.t ? `${Math.round((ride.inZone / ride.t) * 100)} %` : '–'}</b><small>im Ziel</small></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px">
      <button type="button" class="btn big" data-act="resume" style="background:var(--lime);color:var(--dark)">${icon('play')}Weiterfahren</button>
      <button type="button" class="btn outline" data-act="finish" style="height:56px;color:var(--dark)">${icon('stop')}Training beenden</button>
    </div>
  </div>`;
  overlay.addEventListener('click', onClick);
  overlay.addEventListener('keydown', trapFocus);
  document.body.appendChild(overlay);
  app.inert = true;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', FLOOD.pause);
  overlay.querySelector('[data-act=resume]').focus();
}

function updatePauseOverlay() {
  const el = document.getElementById('p-for');
  if (el) el.textContent = fmtTime(state.ride.pauseSeconds);
}

function closeOverlay() {
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  app.inert = false;
  if (overlayReturnFocus?.isConnected) overlayReturnFocus.focus();
  overlayReturnFocus = null;
}

// ---------- end & summary ----------
function screenEnd() {
  const r = state.lastRide;
  const better = r.inZonePct != null && r.previousBest >= 0 ? r.inZonePct - r.previousBest : null;
  const badge = r.inZonePct == null
    ? { t: 'Frei gefahren', s: `Ø ${r.avgCadence} rpm, max ${r.maxCadence} rpm` }
    : better == null ? { t: 'Erste Fahrt mit diesem Programm', s: `${r.inZonePct} % im Ziel – das ist jetzt deine Messlatte` }
      : better > 0 ? { t: 'Neuer Bestwert', s: `${r.inZonePct} % im Ziel – ${better} % mehr als bisher` }
        : { t: `${r.inZonePct} % im Ziel`, s: `Bestwert bleibt ${r.previousBest} %` };
  return `
  <div class="topbar"><span style="font-size:15px;font-weight:800">${esc(r.title)}</span><span class="mono" style="font-size:14px">${fmtTime(r.seconds)}</span></div>
  <div style="margin-top:auto;padding-top:20px">
    <span class="pop" style="display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:999px;background:var(--dark);color:var(--lime);font-size:14px;font-weight:800">${icon('trophy', 'sm')}${badge.t}</span>
    <h1 class="rise e-big" style="margin-top:14px">Ge&shy;schafft.</h1>
    <p class="rise" style="margin:12px 0 0;font-size:20px;font-weight:800;line-height:1.25;animation-delay:250ms">${badge.s}</p>
  </div>
  <div class="metrics num rise" style="text-align:left;margin-top:18px;padding-top:16px;border-top:1.5px solid rgba(11,12,10,.2);animation-delay:400ms">
    <div style="align-items:flex-start"><b style="font-size:30px">${de(r.distance / 1000)}</b><small>km</small></div>
    <div style="align-items:flex-start"><b style="font-size:30px">${r.avgCadence}</b><small>Ø rpm</small></div>
    <div style="align-items:flex-start"><b style="font-size:30px">${r.kcal}</b><small>kcal</small></div>
  </div>
  <div class="push rise" style="display:flex;flex-direction:column;gap:10px;animation-delay:550ms">
    <button type="button" class="btn primary big" data-act="go" data-arg="summary">${icon('activity')}Auswertung ansehen</button>
    <button type="button" class="btn" data-act="go" data-arg="home">${icon('home')}Zur Startseite</button>
  </div>`;
}

function rideCard(r, bestByProgram, selected = false) {
  const bars = r.plan.length
    ? r.plan.map((p) => `<span style="flex-grow:${Math.max(1, p.end - p.start)};height:${Math.round(6 + ((((p.lo + p.hi) / 2) - 60) / 55) * 18)}px;background:#3a3d36"></span>`).join('')
    : '';
  const best = r.inZonePct != null && r.inZonePct === bestByProgram[r.programId]?.pct && bestByProgram[r.programId].count > 1;
  return `
    <button type="button" class="ride" data-act="open" data-arg="${esc(r.id)}"${selected ? ' aria-current="true"' : ''}>
      <span class="ride-head">
        <span class="ride-title"><b>${esc(r.title)}</b>${best ? '<span class="pill">Bestwert</span>' : ''}</span>
        <span class="ride-pct num">${r.inZonePct != null ? `<b class="${r.inZonePct < 75 ? 'low' : ''}">${r.inZonePct} %</b><small>im Ziel</small>` : `<b>Ø ${r.avgCadence}</b><small>rpm</small>`}</span>
      </span>
      <span class="label">${fmtDate(r.date)} · ${fmtTime(r.seconds)}</span>
      ${bars ? `<span class="ride-bars" aria-hidden="true">${bars}</span>` : ''}
      <span class="ride-stats num"><span>${de(r.distance / 1000)} km</span><span>${r.kcal} kcal</span><span>Ø ${r.avgCadence} rpm</span>${icon('chevronRight', 'sm')}</span>
    </button>`;
}

function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

function screenHistory() {
  const rides = store.rides;
  const wide = isWide() && rides.length > 0;
  app.classList.toggle('wide', wide);
  const sel = rides.find((r) => r.id === state.histSel) || rides[0];
  if (wide) state.lastRide = sel;
  const now = new Date();
  const month = rides.filter((r) => { const d = new Date(r.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  const secs = month.reduce((a, r) => a + r.seconds, 0);
  const km = month.reduce((a, r) => a + r.distance, 0) / 1000;
  const scored = month.filter((r) => r.inZonePct != null);
  const avg = scored.length ? Math.round(scored.reduce((a, r) => a + r.inZonePct, 0) / scored.length) : null;
  const bestByProgram = {};
  rides.forEach((r) => {
    if (r.inZonePct == null) return;
    const b = bestByProgram[r.programId] ??= { pct: -1, count: 0 };
    b.pct = Math.max(b.pct, r.inZonePct);
    b.count += 1;
  });

  const thisWeek = weekStart(Date.now());
  const label = (r) => {
    const w = weekStart(r.date);
    if (w >= thisWeek) return 'Diese Woche';
    if (w >= thisWeek - 7 * 86400000) return 'Letzte Woche';
    return new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(r.date);
  };
  let last = null;
  const list = rides.map((r) => {
    const l = label(r);
    const head = l !== last ? `<h2 class="group label">${l}</h2>` : '';
    last = l;
    return head + rideCard(r, bestByProgram, wide && r.id === sel?.id);
  }).join('');

  const topbar = `
  <div class="topbar">
    <button type="button" class="icon-btn" data-act="go" data-arg="home" aria-label="Zurück">${icon('chevronLeft')}</button>
    <h1 class="label" style="font-size:15px">Fahrten</h1>
    <span style="width:44px"></span>
  </div>`;
  if (!rides.length) {
    return `${topbar}
  <div class="card" style="text-align:center;padding:32px 20px">
    <b style="display:block;font-size:17px">Noch keine Fahrten</b>
    <span class="label">Deine erste Fahrt erscheint hier.</span>
  </div>`;
  }
  const monthHero = `
  <div class="hero" style="background:var(--lime);display:flex;justify-content:space-between;align-items:flex-end;min-height:130px">
    <div>
      <div style="font-size:14px;font-weight:600">${new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(now)}</div>
      <div class="num" style="font-size:72px;font-weight:900;line-height:.85;letter-spacing:-.06em;margin-top:4px">${month.length}</div>
      <div style="font-size:15px;font-weight:600">${month.length === 1 ? 'Fahrt' : 'Fahrten'}</div>
    </div>
    <div class="num" style="text-align:right;font-size:14px;font-weight:600;line-height:1.5">
      <div>${fmtTime(secs)} im Sattel</div><div>${de(km)} km</div>${avg != null ? `<div>Ø ${avg} % im Ziel</div>` : ''}
    </div>
  </div>`;
  if (!wide) return `${topbar}${monthHero}<div class="rides">${list}</div>`;
  const { hero, chart, phases } = summaryParts(sel, true);
  return `
  <div class="history wide-hist">
    <div class="hist-list">${topbar}${monthHero}<div class="rides" id="hist-scroll">${list}</div></div>
    <div class="hist-detail">
      ${hero}
      <div class="hist-mid">${chart}${phases}</div>
      <div class="row2">
        <button type="button" class="btn" data-act="fit">${icon('download')}FIT-Datei</button>
        <button type="button" class="btn primary" data-act="go" data-arg="home">${icon('check')}Fertig</button>
      </div>
    </div>
  </div>`;
}

function summaryParts(r, wide = false) {
  const total = r.plan.length ? r.plan[r.plan.length - 1].end : Math.max(60, r.seconds);
  const Y = (c) => (120 - ((Math.max(50, Math.min(120, c)) - 50) / 70) * 120).toFixed(1);
  const bands = r.plan.map((p) => `<rect x="${p.start}" y="${Y(p.hi)}" width="${Math.max(1, p.end - p.start - total * 0.003)}" height="${(Y(p.lo) - Y(p.hi)).toFixed(1)}" fill="#c8f53c" opacity="0.22"/>`).join('');
  const line = r.history.map(([t, c]) => `${t},${Y(c)}`).join(' ');
  // aggregate compliance per phase type (keeps Tabata readable)
  const rows = [];
  r.plan.forEach((p, i) => {
    const st = r.phaseStats[i];
    const key = `${p.type}-${p.lo}-${p.hi}`;
    let row = rows.find((x) => x.key === key);
    if (!row) { row = { key, name: p.name, color: p.color, target: `${p.lo}–${p.hi}`, inZone: 0, total: 0 }; rows.push(row); }
    row.inZone += st.inZone;
    row.total += st.total;
  });
  const metrics = `
  <div class="metrics num">
    <div>${icon('gauge', '', 'style="color:var(--muted)"')}<b>${r.avgCadence}</b><small>Ø rpm</small></div>
    <div>${icon('route', '', 'style="color:var(--muted)"')}<b>${de(r.distance / 1000)}</b><small>km</small></div>
    <div>${icon('flame', '', 'style="color:var(--muted)"')}<b>${r.kcal}</b><small>kcal</small></div>
  </div>`;
  const hero = `
  <div class="hero sum-hero" style="background:var(--lime);display:flex;flex-direction:column;justify-content:space-between">
    <div style="display:flex;justify-content:space-between;font-size:14px;font-weight:600">
      <span>${esc(r.title)} · ${fmtDate(r.date)}</span>
      <span style="display:inline-flex;align-items:center;gap:4px">${icon('clock', 'sm')}${fmtTime(r.seconds)}</span>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:flex-end">
      <div>
        <div class="num sum-pct">${r.inZonePct ?? r.avgCadence}<span>${r.inZonePct != null ? '%' : ''}</span></div>
        <div style="margin-top:6px;font-size:15px;font-weight:600">${r.inZonePct != null ? 'der Zeit im Ziel' : 'Ø rpm'}</div>
      </div>
      ${wide ? metrics : `<div style="width:56px;height:56px;border-radius:999px;background:var(--dark);color:var(--lime);display:flex;align-items:center;justify-content:center">${icon('check', '', 'style="width:28px;height:28px"')}</div>`}
    </div>
  </div>`;
  const chart = `
  <div class="card sum-chart">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span style="display:inline-flex;align-items:center;gap:6px;font-size:15px;font-weight:600">${icon('activity')}Trittfrequenz</span>
      ${r.plan.length ? '<span class="label">Flächen = Ziel</span>' : ''}
    </div>
    <svg viewBox="0 0 ${total} 120" preserveAspectRatio="none" role="img" aria-label="Trittfrequenz über die Fahrt">
      ${bands}
      <polyline fill="none" stroke="#c8f53c" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" points="${line}"/>
    </svg>
    <div class="ticks num" style="margin-top:6px"><span>0</span><span>${fmtTime(total / 2)}</span><span>${fmtTime(total)}</span></div>
  </div>`;
  const phases = rows.length ? `<div class="card sum-phases">
    <div class="label" style="display:flex;justify-content:space-between;padding-bottom:4px"><span>Phase · Ziel rpm</span><span>im Ziel</span></div>
    ${rows.map((x) => {
      const p = x.total ? Math.round((x.inZone / x.total) * 100) : 0;
      const shown = x.total ? `${p} %` : '–';
      return `<div class="comp-row num">        <span style="width:124px;white-space:nowrap">${x.name} <span class="muted">${x.target}</span></span>
        <span class="bar"><i style="width:${p}%;background:${p >= 75 ? 'var(--lime)' : 'var(--orange)'}"></i></span><b class="mono" style="width:44px;text-align:right">${shown}</b></div>`;
    }).join('')}
  </div>` : '';
  return { hero, metrics, chart, phases };
}

function screenSummary() {
  const { hero, metrics, chart, phases } = summaryParts(state.lastRide);
  return `${hero}${metrics}${chart}${phases}
  <div class="row2 push">
    <button type="button" class="btn" data-act="fit">${icon('download')}FIT-Datei</button>
    <button type="button" class="btn primary" data-act="go" data-arg="${state.summaryFrom === 'history' ? 'history' : 'home'}">${icon('check')}Fertig</button>
  </div>`;
}

// ---------- bluetooth log ----------
function logText() {
  const b = state.bike;
  if (!b?.log) return 'Kein Rad verbunden.';
  const head = [
    `kadenz ${APP_VERSION} · ${navigator.userAgent}`,
    `Trittfrequenz-Quelle: ${b.merachActive?.() ? 'MERACH-Kurbelzähler (FFF1)' : 'FTMS (2AD2)'}`,
    `Gerät: ${b.name || '?'}${b.firmware ? ` · Firmware ${b.firmware}` : ''} · Diagnose ${b.diagnostics ? 'an' : 'aus'}`,
    `Trittfrequenz gehalten für ${(holdWindow() / 1000).toFixed(1)} s · typischer Abstand Trittfrequenz > 0: ${median(state.cad?.gaps || [])} ms`,
  ].join('\n');
  return b.log.text(head);
}

function logStats() {
  const b = state.bike;
  if (!b?.log) return '';
  const st = b.log.stats['2AD2'] || b.log.stats.SIM;
  const age = state.cad?.at ? ((Date.now() - state.cad.at) / 1000).toFixed(1) : '–';
  const tile = (label, value) => `<div class="log-tile"><span class="label">${label}</span><b>${value}</b></div>`;
  return [
    tile('Pakete', st ? st.count : 0),
    tile('Ø Abstand', st ? `${b.log.interval(st === b.log.stats.SIM ? 'SIM' : '2AD2')} ms` : '–'),
    tile('Trittfrequenz', `${liveCadence()} rpm`),
    tile('Letzte rpm > 0', `vor ${age} s`),
  ].join('');
}

function updateLog() {
  const now = Date.now();
  if (now - (state.logDrawn || 0) < 500) return;
  state.logDrawn = now;
  const stats = document.getElementById('log-stats');
  const pre = document.getElementById('log-text');
  if (stats) stats.innerHTML = logStats();
  if (pre && !getSelection()?.toString()) {
    const atBottom = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 24;
    pre.textContent = logText().split('\n').slice(-80).join('\n');
    if (atBottom) pre.scrollTop = pre.scrollHeight;
  }
}

function screenLog() {
  return `
  <div class="topbar">
    <button type="button" class="icon-btn" data-act="go" data-arg="connect" aria-label="Zurück">${icon('chevronLeft')}</button>
    <span class="label" style="font-size:15px">Bluetooth-Protokoll</span>
    <span style="width:44px"></span>
  </div>
  <div class="log-stats" id="log-stats">${logStats()}</div>
  <p class="label" style="font-size:14px;line-height:1.4;margin:0">Tritt gleichmäßig ca. eine Minute und tippe dann auf „Teilen“. Die letzten 80 Zeilen stehen hier, beim Teilen geht das ganze Protokoll mit.</p>
  <pre class="log" id="log-text">${esc(logText().split('\n').slice(-80).join('\n'))}</pre>
  <div class="push">
    <button type="button" class="btn primary cta" data-act="copyLog" style="width:100%">${icon('download')}Protokoll teilen</button>
  </div>`;
}

// ---------- video picker ----------
function screenVideos() {
  const sel = store.settings.videoId || '';
  const custom = new Set((store.settings.customVideos || []).map((v) => v.id));
  const row = (v) => `
    <div class="video-item">
      <button type="button" class="video-pick" role="radio" aria-checked="${v.id === sel}" data-act="video" data-arg="${esc(v.id)}">
        <span class="video-thumb">${icon('video')}</span>
        <span style="flex:1;min-width:0;text-align:left"><b style="display:block;font-size:17px">${esc(v.title)}</b>
        <span class="label">${v.minutes ? `${v.minutes} min` : 'eigener Link'}</span></span>
        ${v.id === sel ? icon('check') : ''}
      </button>
      ${custom.has(v.id) ? `<button type="button" class="icon-btn" data-act="removeVideo" data-arg="${esc(v.id)}" aria-label="${esc(v.title)} entfernen">${icon('trash', 'sm')}</button>` : ''}
    </div>`;
  return `
  <div class="topbar">
    <button type="button" class="icon-btn" data-act="go" data-arg="detail" aria-label="Zurück">${icon('chevronLeft')}</button>
    <span class="label" style="font-size:15px">Video</span>
    <span style="width:44px"></span>
  </div>
  <h1 style="font-size:44px;line-height:.95;margin:10px 4px 0">Wohin fährst<br>du heute?</h1>
  <p class="label" style="margin:4px 4px 0;font-size:15px;line-height:1.45">Das Video läuft neben deinen Werten, auf dem iPhone oben darüber. Es ist stumm und läuft so schnell, wie du trittst. In der Pause hält es an.</p>
  <p class="label video-privacy">${icon('info', 'sm')}Beim Start der Fahrt verbindet sich dein Gerät mit YouTube. Ohne Video bleibt alles auf dem Gerät.</p>
  <form class="card video-add" data-form="addVideo">
    <label for="yt-url" class="label">YouTube-Link einfügen</label>
    <div style="display:flex;gap:8px;margin-top:6px">
      <input id="yt-url" type="text" inputmode="url" autocapitalize="off" spellcheck="false" autocomplete="off" placeholder="https://youtube.com/watch?v=…">
      <button class="btn sm primary" type="submit" style="padding:0 18px">Merken</button>
    </div>
  </form>
  <div role="radiogroup" aria-label="Video wählen" style="display:flex;flex-direction:column;gap:6px">
    <div class="video-item"><button type="button" class="video-pick" role="radio" aria-checked="${!sel}" data-act="video" data-arg="">
      <span class="video-thumb none">${icon('videoOff')}</span>
      <span style="flex:1;text-align:left"><b style="display:block;font-size:17px">Ohne Video</b><span class="label">Nur die Werte, groß</span></span>${!sel ? icon('check') : ''}
    </button></div>
    ${allVideos().map(row).join('')}
  </div>`;
}

function addVideo(input) {
  const id = parseYouTubeId(input);
  if (!id) { showToast('Das ist kein YouTube-Link. Kopiere die Adresse aus YouTube und füge sie hier ein.'); return; }
  const custom = store.settings.customVideos || [];
  if (!allVideos().some((v) => v.id === id)) custom.unshift({ id, title: `Eigenes Video ${id}` });
  store.saveSettings({ customVideos: custom.slice(0, 20), videoId: id });
  render();
  announce('Video gemerkt');
}

// ---------- render & events ----------
function render() {
  clearScreen();
  const screens = {
    connect: screenConnect, home: screenHome, modes: screenModes, detail: screenDetail,
    workout: screenWorkout, end: screenEnd, summary: screenSummary, history: screenHistory,
    log: screenLog, videos: screenVideos,
  };
  if ((state.screen === 'end' || state.screen === 'summary') && !state.lastRide) state.screen = 'home';
  if (state.screen === 'workout' && !state.ride) state.screen = 'home';
  if (!screens[state.screen]) state.screen = 'home';
  let html;
  try {
    html = screens[state.screen]();
    if (typeof html !== 'string' || !html.trim()) throw new Error(`Ansicht „${state.screen}“ ist leer`);
  } catch (err) {
    console.error('kadenz: render', state.screen, err);
    app.innerHTML = errorScreen(err);
    return;
  }
  app.innerHTML = html;
  try {
    mountScreen();
  } catch (err) {
    reportError(err, 'Anzeige');
  }
}

function mountScreen() {
  if (state.screen === 'log') state.logTimer = setInterval(updateLog, 1000);
  if (state.screen === 'workout') {
    const yt = document.getElementById('w-yt');
    const vid = selectedVideo();
    if (yt && vid) {
      const note = document.getElementById('w-video-note');
      video = new RideVideo(yt, vid.id, {
        startSeconds: state.ride.videoTime || vid.start || 0,
        onStatus: (msg) => { if (note) note.textContent = msg || 'Video folgt der Trittfrequenz'; },
      });
      video.start();
    }
    roundBands();
    updateWorkout();
    if (state.ride.paused) openPause();
  }
  if (state.screen === 'end' || state.screen === 'detail') setFlood(FLOOD.zone);
}

const actions = {
  go: (arg) => go(arg),
  diagnostics: (_arg, el) => {
    store.saveSettings({ diagnostics: !!el.checked });
    announce(store.settings.diagnostics ? 'Diagnose-Modus an – bitte neu verbinden' : 'Diagnose-Modus aus');
  },
  copyLog: async () => {
    const text = logText();
    try {
      if (navigator.share) await navigator.share({ title: 'kadenz Bluetooth-Protokoll', text });
      else { await navigator.clipboard.writeText(text); announce('Protokoll kopiert'); }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      const pre = document.getElementById('log-text');
      if (pre) { getSelection().selectAllChildren(pre); announce('Text markiert – bitte manuell kopieren'); }
    }
  },
  connect: () => connectBike(false),
  demo: () => connectBike(true),
  disconnect: () => { state.bike?.disconnect(); state.bike = null; state.bikeStatus = 'idle'; render(); },
  reconnect: async () => {
    const demo = state.demo;
    await connectBike(demo);
    if (state.ride) state.ride.lost = state.bikeStatus !== 'connected';
    updateWorkout();
  },
  pick: (id) => { state.programId = id; persist(); render(); },
  detail: (id) => {
    const p = findProgram(id);
    if (state.programId !== id && p.scalable) state.minutes = p.baseMinutes;
    state.programId = id;
    persist();
    go('detail');
  },
  level: (i) => { state.level = Number(i); persist(); render(); },
  start: (id) => {
    if (state.bikeStatus !== 'connected') { go('connect'); return; }
    beep(1, 1); // unlock audio on iOS with a user gesture
    startRide(id);
  },
  free: () => {
    if (state.bikeStatus !== 'connected') { go('connect'); return; }
    startRide('free');
  },
  pause: () => togglePause(),
  resume: () => togglePause(),
  finish: () => finishRide(),
  sound: () => {
    state.sound = !state.sound;
    persist();
    const b = document.getElementById('w-sound');
    if (b) b.innerHTML = icon(state.sound ? 'volume' : 'volumeOff');
  },
  open: (id) => {
    const r = store.rides.find((x) => x.id === id);
    if (!r) return;
    state.lastRide = r;
    if (isWide()) {
      const scroll = document.getElementById('hist-scroll')?.scrollTop ?? 0;
      state.histSel = id;
      render();
      const list = document.getElementById('hist-scroll');
      if (list) list.scrollTop = scroll;
      document.querySelector('.ride[aria-current]')?.focus({ preventScroll: true });
      return;
    }
    state.summaryFrom = 'history';
    go('summary');
  },
  fit: () => downloadFit(state.lastRide),
  video: (id) => { store.saveSettings({ videoId: id || '' }); render(); },
  removeVideo: (id) => {
    const custom = (store.settings.customVideos || []).filter((v) => v.id !== id);
    store.saveSettings({ customVideos: custom, videoId: store.settings.videoId === id ? '' : store.settings.videoId });
    render();
  },
  reload: () => location.reload(),
};

function onClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  try {
    const result = actions[el.dataset.act]?.(el.dataset.arg, el);
    if (result && typeof result.catch === 'function') result.catch((err) => reportError(err));
  } catch (err) {
    reportError(err);
  }
}
app.addEventListener('click', onClick);
app.addEventListener('input', (e) => {
  if (e.target.dataset.input !== 'minutes') return;
  state.minutes = Number(e.target.value);
  const label = e.target.closest('.card')?.querySelector('label b');
  if (label) label.textContent = `${state.minutes} min`;
});
app.addEventListener('submit', (e) => {
  if (e.target.dataset.form !== 'addVideo') return;
  e.preventDefault();
  addVideo(e.target.querySelector('input')?.value);
});
app.addEventListener('change', (e) => {
  if (e.target.dataset.input !== 'minutes') return;
  persist();
  render();
  document.getElementById('dur')?.focus();
});
window.addEventListener('resize', () => {
  if (state.screen !== 'workout' && state.screen !== 'history') return;
  if (isWide() !== app.classList.contains('wide')) render();
  else if (state.screen === 'workout' && isCompact() !== app.classList.contains('compact')) render();
});
window.addEventListener('beforeunload', (e) => {
  if (state.ride && !state.ride.finished && state.ride.started) { e.preventDefault(); e.returnValue = ''; }
});

// Demo shortcut: ?demo connects the simulator right away.
if (new URLSearchParams(location.search).has('demo')) connectBike(true).then(() => go('home'));
else render();

setTimeout(checkForUpdate, 1500);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

export { state, PHASE_TYPES, FREE_RIDE };
