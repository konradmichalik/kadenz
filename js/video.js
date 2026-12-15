// Optional YouTube video during a ride (tablet / landscape only).
// The video plays muted and its speed follows the cadence in coarse steps.

export const SUGGESTED_VIDEOS = [
  { id: 'v30uG7yFf4g', title: 'Allgäu · Flüsse und Seen', minutes: 60 },
  { id: 'AX8sC_kR46M', title: 'Bayern im Herbst', minutes: 60 },
  { id: 'oyHU84nY3CY', title: 'Heiligenblut · Großglockner', minutes: 60 },
  { id: 'U94MF1ZF81o', title: 'Dolomiten · Abfahrt Drei Zinnen', minutes: 30 },
  { id: 'VbesHxGj5SY', title: 'Verdonschlucht', minutes: 60 },
  { id: 'HbG3xWzEPMo', title: 'Südtirol · Dolomiten', minutes: 90 },
];

const ID = /^[A-Za-z0-9_-]{11}$/;

/** Video id from a YouTube link (watch, youtu.be, embed, shorts, live) or a bare id; null if none. */
export function parseYouTubeId(input) {
  const text = String(input ?? '').trim();
  if (ID.test(text)) return text;
  let url;
  try { url = new URL(text.startsWith('http') ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v');
    const m = url.pathname.match(/^\/(embed|shorts|live|v)\/([^/?#]+)/);
    if (!id && m) id = m[2];
  }
  return id && ID.test(id) ? id : null;
}

export const thumbnail = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

let apiPromise = null;
/** Loads the YouTube IFrame API once. Rejects after 12 s (offline, blocked). */
export function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { apiPromise = null; reject(new Error('YouTube nicht erreichbar')); }, 12000);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => { clearTimeout(timer); apiPromise = null; reject(new Error('YouTube nicht erreichbar')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

const ERRORS = {
  2: 'Ungültige Video-ID',
  5: 'Video lässt sich hier nicht abspielen',
  100: 'Video nicht gefunden oder privat',
  101: 'Der Kanal erlaubt kein Einbetten',
  150: 'Der Kanal erlaubt kein Einbetten',
  153: 'YouTube hat die Seite nicht erkannt',
};

const RATE_MIN = 0.5;
const RATE_MAX = 1.75;
const RATE_HOLD_MS = 3000;

/** Pick the playback rate closest to cadence / reference from the rates the player offers. */
export function pickRate(cadence, reference, rates) {
  const usable = rates.filter((r) => r >= RATE_MIN && r <= RATE_MAX);
  const list = usable.length ? usable : [1];
  const want = Math.min(RATE_MAX, Math.max(RATE_MIN, cadence / Math.max(1, reference)));
  return list.reduce((best, r) => (Math.abs(r - want) < Math.abs(best - want) ? r : best), list[0]);
}

export class RideVideo {
  constructor(el, videoId, { startSeconds = 0, onStatus = () => {} } = {}) {
    this.el = el;
    this.videoId = videoId;
    this.startSeconds = startSeconds;
    this.onStatus = onStatus;
    this.player = null;
    this.ready = false;
    this.failed = false;
    this.rate = 1;
    this.rateAt = 0;
    this.wantPlay = false;
    this.destroyed = false;
    this.lastTime = startSeconds;
  }

  async start() {
    this.onStatus('Video lädt …');
    try {
      const YT = await loadYouTubeApi();
      if (this.destroyed) return;
      this.player = new YT.Player(this.el, {
        videoId: this.videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1, mute: 1, rel: 0, controls: 1, start: Math.floor(this.startSeconds),
          origin: location.origin,
        },
        events: {
          onReady: () => {
            this.ready = true;
            this.onStatus('');
            this.player.mute();
            if (this.wantPlay) this.player.playVideo();
          },
          onError: (e) => this.fail(ERRORS[e.data] || `YouTube-Fehler ${e.data}`),
          onAutoplayBlocked: () => this.onStatus('Tippe einmal aufs Video, damit es startet'),
          onPlaybackRateChange: (e) => { this.rate = e.data; },
          onStateChange: (e) => { if (e.data === 1) this.onStatus(''); },
        },
      });
    } catch (err) {
      this.fail(err.message || 'YouTube nicht erreichbar');
    }
  }

  fail(message) {
    this.failed = true;
    this.onStatus(`${message} – das Training läuft ohne Video weiter.`);
  }

  /** Call once a second: active = riding (started, not paused). */
  update(cadence, reference, active) {
    this.wantPlay = active;
    if (!this.ready || this.failed || this.destroyed) return;
    const p = this.player;
    try {
      this.lastTime = p.getCurrentTime?.() ?? this.lastTime;
      const playing = p.getPlayerState?.() === 1;
      if (!active) { if (playing) p.pauseVideo(); return; }
      if (!playing && p.getPlayerState?.() !== 3) p.playVideo();
      if (cadence <= 0) return; // a stop is about to pause the ride; keep the speed until then
      const now = Date.now();
      const next = pickRate(cadence, reference, p.getAvailablePlaybackRates?.() || [1]);
      if (next !== this.rate && now - this.rateAt >= RATE_HOLD_MS) {
        this.rateAt = now;
        this.rate = next;
        p.setPlaybackRate(next);
      }
    } catch (err) {
      console.warn('kadenz: video update', err);
    }
  }

  get time() { return this.lastTime || 0; }

  destroy() {
    this.destroyed = true;
    try { this.player?.destroy?.(); } catch { /* ignore */ }
    this.player = null;
  }
}
