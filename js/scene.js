// Animated landscape scene with a silhouette cyclist. Speed follows cadence,
// the landscape changes with the cadence level and rolls in from the right.

const NS = 'http://www.w3.org/2000/svg';
const TERRAIN = {"warm": {"far": "M0 186.0 C23.3 185.3 38.3 178.3 60 178.0 C81.7 177.7 106.7 184.7 130 184.0 C153.3 183.3 176.7 174.3 200 174.0 C223.3 173.7 245.0 180.0 270 182.0 C295.0 184.0 326.7 186.7 350 186.0 C373.3 185.3 388.3 178.3 410 178.0 C431.7 177.7 456.7 184.7 480 184.0 C503.3 183.3 526.7 174.3 550 174.0 C573.3 173.7 595.0 180.0 620 182.0 C645.0 184.0 676.7 186.7 700 186.0 L700 300 L0 300 Z", "mid": "M0 214.0 C28.3 214.3 51.7 208.0 80 208.0 C108.3 208.0 140.0 214.3 170 214.0 C200.0 213.7 230.0 206.0 260 206.0 C290.0 206.0 321.7 213.7 350 214.0 C378.3 214.3 401.7 208.0 430 208.0 C458.3 208.0 490.0 214.3 520 214.0 C550.0 213.7 580.0 206.0 610 206.0 C640.0 206.0 671.7 213.7 700 214.0 L700 300 L0 300 Z"}, "rec": {"far": "M0 192.0 L350 192.0 L700 192.0 L700 300 L0 300 Z", "mid": "M0 212.0 C21.7 210.3 46.7 199.7 70 200.0 C93.3 200.3 115.0 214.3 140 214.0 C165.0 213.7 195.0 198.7 220 198.0 C245.0 197.3 268.3 207.7 290 210.0 C311.7 212.3 328.3 213.7 350 212.0 C371.7 210.3 396.7 199.7 420 200.0 C443.3 200.3 465.0 214.3 490 214.0 C515.0 213.7 545.0 198.7 570 198.0 C595.0 197.3 618.3 207.7 640 210.0 C661.7 212.3 678.3 213.7 700 212.0 L700 300 L0 300 Z"}, "base": {"far": "M0 170.0 C16.7 170.3 31.7 152.7 50 152.0 C68.3 151.3 90.0 167.0 110 166.0 C130.0 165.0 148.3 146.3 170 146.0 C191.7 145.7 218.3 163.3 240 164.0 C261.7 164.7 281.7 149.0 300 150.0 C318.3 151.0 333.3 169.7 350 170.0 C366.7 170.3 381.7 152.7 400 152.0 C418.3 151.3 440.0 167.0 460 166.0 C480.0 165.0 498.3 146.3 520 146.0 C541.7 145.7 568.3 163.3 590 164.0 C611.7 164.7 631.7 149.0 650 150.0 C668.3 151.0 683.3 169.7 700 170.0 L700 300 L0 300 Z", "mid": "M0 206.0 C23.3 204.3 38.3 190.3 60 190.0 C81.7 189.7 106.7 204.7 130 204.0 C153.3 203.3 176.7 186.7 200 186.0 C223.3 185.3 245.0 196.7 270 200.0 C295.0 203.3 326.7 207.7 350 206.0 C373.3 204.3 388.3 190.3 410 190.0 C431.7 189.7 456.7 204.7 480 204.0 C503.3 203.3 526.7 186.7 550 186.0 C573.3 185.3 595.0 196.7 620 200.0 C645.0 203.3 676.7 207.7 700 206.0 L700 300 L0 300 Z"}, "tempo": {"far": "M0 180.0 L20 180.0 L26 150.0 L90 150.0 L96 170.0 L140 170.0 L146 140.0 L210 140.0 L216 176.0 L270 176.0 L276 158.0 L320 158.0 L326 180.0 L350 180.0 L370 180.0 L376 150.0 L440 150.0 L446 170.0 L490 170.0 L496 140.0 L560 140.0 L566 176.0 L620 176.0 L626 158.0 L670 158.0 L676 180.0 L700 180.0 L700 300 L0 300 Z", "mid": "M0 210.0 C30.0 209.7 60.0 197.7 90 198.0 C120.0 198.3 151.7 211.7 180 212.0 C208.3 212.3 231.7 200.3 260 200.0 C288.3 199.7 320.0 210.3 350 210.0 C380.0 209.7 410.0 197.7 440 198.0 C470.0 198.3 501.7 211.7 530 212.0 C558.3 212.3 581.7 200.3 610 200.0 C638.3 199.7 670.0 210.3 700 210.0 L700 300 L0 300 Z"}, "sprint": {"far": "M0 176.0 L34 128.0 L62 160.0 L104 106.0 L140 150.0 L176 122.0 L214 164.0 L252 112.0 L292 156.0 L350 176.0 L384 128.0 L412 160.0 L454 106.0 L490 150.0 L526 122.0 L564 164.0 L602 112.0 L642 156.0 L700 176.0 L700 300 L0 300 Z", "mid": "M0 212.0 L50 186.0 L96 206.0 L150 180.0 L206 204.0 L262 184.0 L310 204.0 L350 212.0 L400 186.0 L446 206.0 L500 180.0 L556 204.0 L612 184.0 L660 204.0 L700 212.0 L700 300 L0 300 Z"}, "cool": {"far": "M0 174.0 C21.7 171.0 46.7 150.7 70 150.0 C93.3 149.3 116.7 170.7 140 170.0 C163.3 169.3 185.0 146.3 210 146.0 C235.0 145.7 266.7 163.3 290 168.0 C313.3 172.7 328.3 177.0 350 174.0 C371.7 171.0 396.7 150.7 420 150.0 C443.3 149.3 466.7 170.7 490 170.0 C513.3 169.3 535.0 146.3 560 146.0 C585.0 145.7 616.7 163.3 640 168.0 C663.3 172.7 678.3 177.0 700 174.0 L700 300 L0 300 Z", "mid": "M0 208.0 C28.3 208.3 60.0 195.7 90 196.0 C120.0 196.3 150.0 210.3 180 210.0 C210.0 209.7 241.7 194.3 270 194.0 C298.3 193.7 321.7 207.7 350 208.0 C378.3 208.3 410.0 195.7 440 196.0 C470.0 196.3 500.0 210.3 530 210.0 C560.0 209.7 591.7 194.3 620 194.0 C648.3 193.7 671.7 207.7 700 208.0 L700 300 L0 300 Z"}};

export const SCENES = {
  warm:   { name: 'Morgenwiese', range: 'unter 70 rpm', skyTop: '#d6efe8', skyBottom: '#eaf6f1', sun: '#fbfdf9', cloud: '#ffffff', far: '#b5e3d6', mid: '#7cc2ae', near: '#2f5c50', nearHi: '#3f7365', frame: '#2f8a76', accent: '#f6c96a', trees: true },
  rec:    { name: 'Küste', range: '70–80 rpm', skyTop: '#d4e2f8', skyBottom: '#e8f0fb', sun: '#f9fbff', cloud: '#ffffff', far: '#7fa6e0', mid: '#e9d9b4', near: '#2c3a54', nearHi: '#3b4c6c', frame: '#4a6fb0', accent: '#f49a9a', sea: true },
  base:   { name: 'Wald & Hügel', range: '80–90 rpm', skyTop: '#e6f2c4', skyBottom: '#f3f8e2', sun: '#fdfef6', cloud: '#ffffff', far: '#c6e27a', mid: '#7ea33a', near: '#34502a', nearHi: '#456a37', frame: '#5f8a22', accent: '#f6c96a', trees: true },
  tempo:  { name: 'Canyon', range: '90–100 rpm', skyTop: '#f8deaa', skyBottom: '#fbecd0', sun: '#fff8ea', cloud: '#fff4dc', far: '#e8a45a', mid: '#c97f3c', near: '#4a3a2a', nearHi: '#5e4a35', frame: '#b2701f', accent: '#a9c4f2' },
  sprint: { name: 'Gipfelsturm', range: '100–110 rpm', skyTop: '#f7c0b6', skyBottom: '#fbe0d6', sun: '#fff3ef', cloud: '#fff0ec', far: '#d9787a', mid: '#a9545a', near: '#3e2228', nearHi: '#563038', frame: '#c4434a', accent: '#f6c96a' },
  cool:   { name: 'Nachtfahrt', range: 'über 110 rpm', skyTop: '#25233f', skyBottom: '#3e3562', sun: '#f3eeff', cloud: '#463c6c', far: '#5d4f8c', mid: '#3f3468', near: '#17142a', nearHi: '#262041', frame: '#c9b6f0', accent: '#9ed9c9', night: true },
};
const RANGES = { warm: [0, 70], rec: [70, 80], base: [80, 90], tempo: [90, 100], sprint: [100, 110], cool: [110, 999] };
export const RIDERS = ['silhouette', 'aero', 'aufrecht', 'zopf', 'schal'];
const TRANS_MS = 1600;

export function sceneFor(rpm) {
  if (rpm < 70) return 'warm';
  if (rpm < 80) return 'rec';
  if (rpm < 90) return 'base';
  if (rpm < 100) return 'tempo';
  if (rpm <= 110) return 'sprint';
  return 'cool';
}

const STARS = '<circle cx="30" cy="30" r="1.2"/><circle cx="74" cy="62" r="1"/><circle cx="118" cy="24" r="1.4"/><circle cx="160" cy="70" r="1"/><circle cx="196" cy="38" r="1.2"/><circle cx="300" cy="28" r="1"/><circle cx="330" cy="76" r="1.3"/><circle cx="140" cy="100" r="0.9"/><circle cx="52" cy="96" r="1"/>';
const TREES = '<path d="M60 200 l9 -30 l9 30 z"/><path d="M76 202 l7 -22 l7 22 z"/><path d="M236 196 l8 -26 l8 26 z"/><path d="M410 200 l9 -30 l9 30 z"/><path d="M426 202 l7 -22 l7 22 z"/><path d="M586 196 l8 -26 l8 26 z"/>';
const GLINTS = '<rect x="30" y="198" width="22" height="2" rx="1"/><rect x="120" y="206" width="30" height="2" rx="1"/><rect x="250" y="200" width="18" height="2" rx="1"/><rect x="380" y="198" width="22" height="2" rx="1"/><rect x="470" y="206" width="30" height="2" rx="1"/><rect x="600" y="200" width="18" height="2" rx="1"/>';
const DASHES = '<rect x="10" y="252" width="26" height="3" rx="1.5"/><rect x="96" y="262" width="40" height="3" rx="1.5"/><rect x="210" y="254" width="18" height="3" rx="1.5"/><rect x="280" y="266" width="34" height="3" rx="1.5"/><rect x="360" y="252" width="26" height="3" rx="1.5"/><rect x="446" y="262" width="40" height="3" rx="1.5"/><rect x="560" y="254" width="18" height="3" rx="1.5"/><rect x="630" y="266" width="34" height="3" rx="1.5"/>';

const sky = (p) => `
  <g data-r="${p}sky">
    <rect data-r="${p}skyTop" x="0" y="0" width="350" height="300"/>
    <rect data-r="${p}skyBottom" x="0" y="130" width="350" height="170"/>
    <g data-r="${p}stars" fill="#f8f4ec">${STARS}</g>
    <circle data-r="${p}sun" cx="258" cy="124" r="30"/>
    <circle data-r="${p}moonCut" cx="270" cy="62" r="26"/>
  </g>`;

const land = (p) => `
  <g data-r="${p}far"><path data-r="${p}farPath"/><g data-r="${p}glints" fill="#ffffff" opacity="0.7">${GLINTS}</g></g>
  <g data-r="${p}mid"><path data-r="${p}midPath"/><g data-r="${p}trees">${TREES}</g></g>
  <g data-r="${p}near"><rect data-r="${p}nearRect" x="0" y="240" width="700" height="60"/><g data-r="${p}dashes">${DASHES}</g></g>`;

const TORSO = '<path class="ink-fill" d="M143 180 C146 166 156 152 172 146 C180 143 187 148 184 155 C181 161 172 160 166 165 C160 170 157 176 156 183 Z"/>';
const ARM = '<path class="ink-line" stroke-width="5.5" d="M176 151 L187 163 L194 176"/>';
const LEG = '<polyline data-r="legFront" class="ink-line" stroke-width="9" points="150,176 170,196 160,213"/>';

const RIDER_PARTS = {
  silhouette: `${TORSO}${ARM}${LEG}<circle class="ink-fill" cx="184" cy="139" r="8"/><path class="accent-fill" d="M175 138 C175 128 187 125 193 131 L196 136 Z"/>`,
  aero: `<path class="ink-fill" d="M143 181 C148 170 160 160 178 155 C187 153 191 160 186 165 C176 168 166 172 157 184 Z"/><path class="ink-line" stroke-width="5" d="M182 157 L190 168 L196 177"/>${LEG}<circle class="ink-fill" cx="191" cy="151" r="7.5"/><path class="accent-fill" d="M199 149 C198 142 188 140 183 145 L170 150 C177 152 190 153 199 149 Z"/>`,
  aufrecht: `<path class="ink-fill" d="M144 181 C144 166 148 152 156 142 C162 136 170 140 168 147 C165 156 160 166 158 183 Z"/><path class="ink-line" stroke-width="5.5" d="M162 144 L178 162 L194 176"/>${LEG}<circle class="ink-fill" cx="163" cy="129" r="8"/><path class="accent-fill" d="M155 127 C155 118 168 116 172 124 L179 126 L155 128 Z"/>`,
  zopf: `<path class="ink-fill" d="M177 137 C170 139 164 145 159 151 C167 149 174 146 179 142 Z"/>${TORSO}${ARM}${LEG}<circle class="ink-fill" cx="184" cy="139" r="8"/><path class="accent-fill" d="M176 137 C176 129 188 127 192 133 L199 135 L176 138 Z"/>`,
  schal: `${TORSO}<path class="accent-line" stroke-width="4" d="M175 149 C167 146 158 145 149 139"/><path class="accent-line" stroke-width="3.4" d="M175 149 C167 151 160 152 151 149"/>${ARM}${LEG}<circle class="ink-fill" cx="184" cy="139" r="8"/><path class="accent-fill" d="M176 137 C176 127 192 127 192 137 Z"/><circle class="accent-fill" cx="184" cy="126" r="3.2"/>`,
};

function svgMarkup(rider, uid) {
  return `
<svg viewBox="0 0 350 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><clipPath id="${uid}" clipPathUnits="userSpaceOnUse"><rect data-r="clip" x="0" y="0" width="700" height="300"/></clipPath><clipPath id="${uid}p" clipPathUnits="userSpaceOnUse"><rect data-r="clipPrev" x="0" y="0" width="0" height="300"/></clipPath></defs>
  ${sky('p_')}
  ${sky('c_')}
  <g data-r="cloud">
    <rect x="40" y="52" width="60" height="12" rx="6"/><rect x="56" y="44" width="30" height="12" rx="6"/><rect x="230" y="36" width="44" height="10" rx="5"/>
    <rect x="390" y="52" width="60" height="12" rx="6"/><rect x="406" y="44" width="30" height="12" rx="6"/><rect x="580" y="36" width="44" height="10" rx="5"/>
  </g>
  <g data-r="p_land" clip-path="url(#${uid}p)">${land('p_')}</g>
  <g clip-path="url(#${uid})">${land('c_')}</g>
  <g data-r="wind" stroke-width="1.6" stroke-linecap="round" opacity="0">
    <path d="M20 160 h34 M120 186 h48 M230 150 h30 M300 200 h40 M370 160 h34 M470 186 h48 M580 150 h30 M650 200 h40"/>
    <path stroke-width="1.2" d="M70 222 h22 M190 230 h30 M420 222 h22 M540 230 h30"/>
  </g>
  <g transform="translate(165 240) scale(0.62) translate(-165 -240)">
    <ellipse cx="165" cy="241" rx="50" ry="4" fill="#000" opacity="0.14"/>
    <polyline data-r="legBack" class="ink-line" stroke-width="9" opacity="0.5" points="150,176 166,198 160,231"/>
    <g data-r="wheelR" class="ink-line" style="transform-origin:130px 222px">
      <circle cx="130" cy="222" r="18" stroke-width="3.8"/><circle cx="130" cy="222" r="13.5" stroke-width="1" opacity="0.3"/>
      <path d="M130 208.5 L130 235.5 M116.5 222 L143.5 222" stroke-width="1.2" opacity="0.4"/>
    </g>
    <g data-r="wheelF" class="ink-line" style="transform-origin:200px 222px">
      <circle cx="200" cy="222" r="18" stroke-width="3.8"/><circle cx="200" cy="222" r="13.5" stroke-width="1" opacity="0.3"/>
      <path d="M200 208.5 L200 235.5 M186.5 222 L213.5 222" stroke-width="1.2" opacity="0.4"/>
    </g>
    <path class="frame-line" stroke-width="3.4" d="M130 222 L160 222 L151 186 Z M151 186 L189 186 L160 222 M189 186 L200 222"/>
    <path class="ink-line" stroke-width="2.8" d="M189 186 L191 177 C195 174 200 176 198 181"/>
    <path class="ink-line" stroke-width="2.8" d="M151 186 L150 180"/>
    <path class="ink-line" stroke-width="4" d="M142 179 C147 176.5 153 176.5 158 179"/>
    ${RIDER_PARTS[rider] || RIDER_PARTS.silhouette}
    <g data-r="crank" class="ink-line" style="transform-origin:160px 222px"><path stroke-width="3" d="M160 213 L160 231"/></g>
    <circle class="frame-fill" cx="160" cy="222" r="3.4"/>
    <circle class="ink-fill" cx="130" cy="222" r="2.2"/><circle class="ink-fill" cx="200" cy="222" r="2.2"/>
  </g>
</svg>
<span class="scene-label" data-r="label"></span>`;
}

function leg(a) {
  const H = [150, 176], C = [160, 222], r = 9, L1 = 29, L2 = 29;
  const P = [C[0] + r * Math.cos(a), C[1] + r * Math.sin(a)];
  const dx = P[0] - H[0], dy = P[1] - H[1];
  const len = Math.hypot(dx, dy);
  const d = Math.min(L1 + L2 - 0.5, len);
  const k = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, L1 * L1 - k * k));
  const ux = dx / len, uy = dy / len;
  const K = [H[0] + ux * k + uy * hh, H[1] + uy * k - ux * hh];
  return `${H[0]},${H[1]} ${K[0].toFixed(1)},${K[1].toFixed(1)} ${P[0].toFixed(1)},${P[1].toFixed(1)}`;
}

let counter = 0;

/**
 * Mount a scene into a container element.
 * options: { rider: 'zufall' | one of RIDERS, scene: 'auto' | scene key, rpm, label: boolean }
 */
export function createScene(container, options = {}) {
  const rider = !options.rider || options.rider === 'zufall'
    ? RIDERS[Math.floor(Math.random() * RIDERS.length)]
    : options.rider;
  const uid = `kadenz-clip-${++counter}`;
  container.classList.add('scene');
  container.innerHTML = svgMarkup(rider, uid);
  const R = {};
  container.querySelectorAll('[data-r]').forEach((el) => { R[el.dataset.r] = el; });

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const s = {
    rpm: options.rpm ?? 0, paused: false, fixed: options.scene && options.scene !== 'auto' ? options.scene : null,
    pos: 0, ang: 0, smooth: options.rpm ?? 85, last: 0,
    cur: null, prev: null, transStart: 0, trans: 1, lastChange: -1e9, showLabel: options.label !== false,
  };
  s.cur = s.fixed || sceneFor(s.smooth);

  function paint(prefix, key) {
    const m = SCENES[key];
    const t = TERRAIN[key];
    const set = (k, attr, v) => R[prefix + k]?.setAttribute(attr, v);
    set('skyTop', 'fill', m.skyTop);
    set('skyBottom', 'fill', m.skyBottom);
    set('sun', 'fill', m.sun);
    set('sun', 'cy', m.night ? 70 : 124);
    set('moonCut', 'fill', m.skyTop);
    R[prefix + 'moonCut'].style.display = m.night ? '' : 'none';
    R[prefix + 'stars'].style.display = m.night ? '' : 'none';
    set('farPath', 'd', t.far); set('farPath', 'fill', m.far);
    set('midPath', 'd', t.mid); set('midPath', 'fill', m.mid);
    R[prefix + 'trees'].setAttribute('fill', m.mid);
    R[prefix + 'trees'].style.display = m.trees ? '' : 'none';
    R[prefix + 'glints'].style.display = m.sea ? '' : 'none';
    set('nearRect', 'fill', m.near);
    R[prefix + 'dashes'].setAttribute('fill', m.nearHi);
  }

  function paintCurrent() {
    const m = SCENES[s.cur];
    paint('c_', s.cur);
    R.cloud.setAttribute('fill', m.cloud);
    R.wind.setAttribute('stroke', m.night ? '#f1ecff' : '#ffffff');
    container.style.setProperty('--ink', m.night ? '#f1ecff' : '#1e2a24');
    container.style.setProperty('--frame', m.frame);
    container.style.setProperty('--accent', m.accent);
    container.style.background = m.skyBottom;
    R.label.textContent = `${m.name} · ${m.range}`;
    R.label.style.display = s.showLabel ? '' : 'none';
  }

  function startTransition(next, now) {
    if (reduce) { s.cur = next; s.prev = null; paintCurrent(); return; }
    s.prev = s.cur;
    s.cur = next;
    s.transStart = now;
    s.lastChange = now;
    s.trans = 0;
    paint('p_', s.prev);
    R.p_sky.style.display = '';
    R.p_land.style.display = '';
    paintCurrent();
  }

  function draw() {
    const tx = (el, f) => el?.setAttribute('transform', `translate(${(-((s.pos * f) % 350)).toFixed(2)} 0)`);
    tx(R.cloud, 0.06);
    for (const p of ['c_', 'p_']) { tx(R[p + 'far'], 0.18); tx(R[p + 'mid'], 0.5); tx(R[p + 'near'], 1); }
    tx(R.wind, 1.8);
    R.wind.setAttribute('opacity', Math.max(0, Math.min(0.8, ((s.paused ? 0 : s.rpm) - 92) / 22)).toFixed(2));
    const t = s.prev ? s.trans : 1;
    const edge = 380 * (1 - t);
    R.clip.setAttribute('x', edge.toFixed(1));
    R.clipPrev.setAttribute('width', s.prev ? (edge + 0.5).toFixed(1) : '0');
    R.c_sky.setAttribute('opacity', t.toFixed(3));
    const wheelDeg = ((s.pos / 18) * 180 / Math.PI) % 360;
    R.wheelR.style.transform = `rotate(${wheelDeg}deg)`;
    R.wheelF.style.transform = `rotate(${wheelDeg}deg)`;
    R.crank.style.transform = `rotate(${s.ang * 180 / Math.PI}deg)`;
    R.legFront.setAttribute('points', leg(s.ang + Math.PI / 2));
    R.legBack.setAttribute('points', leg(s.ang - Math.PI / 2));
  }

  let raf = 0;
  function loop(ts) {
    const dt = s.last ? Math.min(0.05, (ts - s.last) / 1000) : 0;
    s.last = ts;
    const rpm = s.paused || reduce ? 0 : s.rpm;
    s.ang += (rpm / 60) * Math.PI * 2 * dt;
    s.pos += 70 * Math.pow(rpm / 85, 1.9) * dt;
    if (!s.paused) s.smooth += (s.rpm - s.smooth) * Math.min(1, dt * 1.2);

    if (s.prev) {
      const p = Math.min(1, (ts - s.transStart) / TRANS_MS);
      s.trans = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (p >= 1) { s.prev = null; s.trans = 1; R.p_sky.style.display = 'none'; R.p_land.style.display = 'none'; }
    } else {
      const target = s.fixed || sceneFor(s.smooth);
      const [lo, hi] = RANGES[s.cur];
      const outside = s.fixed ? target !== s.cur : (s.smooth < lo - 2 || s.smooth > hi + 2);
      if (outside && target !== s.cur && ts - s.lastChange > 2500) startTransition(target, ts);
    }
    draw();
    raf = requestAnimationFrame(loop);
  }

  R.p_sky.style.display = 'none';
  R.p_land.style.display = 'none';
  paintCurrent();
  draw();
  raf = requestAnimationFrame(loop);

  return {
    rider,
    setRpm(rpm) { s.rpm = rpm; },
    setPaused(paused) { s.paused = paused; },
    setScene(key) { s.fixed = key === 'auto' ? null : key; },
    get sceneKey() { return s.cur; },
    destroy() { cancelAnimationFrame(raf); container.innerHTML = ''; },
  };
}
