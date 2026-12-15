// Bluetooth FTMS (Fitness Machine Service) access for indoor bikes.
// Works with Web Bluetooth (Chrome/Edge) and the WebBLE Safari extension (navigator.webble).

const uuid = (short) => `0000${short.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

export const FTMS_SERVICE = uuid(0x1826);
export const CHAR = {
  feature: uuid(0x2acc),
  indoorBikeData: uuid(0x2ad2),
  controlPoint: uuid(0x2ad9),
  machineStatus: uuid(0x2ada),
};
const DEVICE_INFO = uuid(0x180a);
const FIRMWARE_REV = uuid(0x2a26);

export function bluetoothApi() {
  if (typeof navigator === 'undefined') return null;
  return navigator.bluetooth || navigator.webble || null;
}

// Indoor Bike Data fields in flag order: [flag bit, size in bytes, reader].
// Bit 0 "More Data" is inverted: 0 means instantaneous speed is present.
const BIKE_FIELDS = [
  [0x0001, 2, (dv, o) => ({ speed: dv.getUint16(o, true) / 100 }), true],
  [0x0002, 2, (dv, o) => ({ avgSpeed: dv.getUint16(o, true) / 100 })],
  [0x0004, 2, (dv, o) => ({ cadence: dv.getUint16(o, true) / 2 })],
  [0x0008, 2, (dv, o) => ({ avgCadence: dv.getUint16(o, true) / 2 })],
  [0x0010, 3, (dv, o) => ({ distance: dv.getUint16(o, true) + (dv.getUint8(o + 2) << 16) })],
  [0x0020, 2, (dv, o) => ({ resistance: dv.getInt16(o, true) })],
  [0x0040, 2, (dv, o) => ({ power: dv.getInt16(o, true) })],
  [0x0080, 2, (dv, o) => ({ avgPower: dv.getInt16(o, true) })],
  [0x0100, 5, (dv, o) => ({ kcal: dv.getUint16(o, true), kcalPerHour: dv.getUint16(o + 2, true), kcalPerMinute: dv.getUint8(o + 4) })],
  [0x0200, 1, (dv, o) => ({ heartRate: dv.getUint8(o) })],
  [0x0400, 1, (dv, o) => ({ met: dv.getUint8(o) / 10 })],
  [0x0800, 2, (dv, o) => ({ elapsed: dv.getUint16(o, true) })],
  [0x1000, 2, (dv, o) => ({ remaining: dv.getUint16(o, true) })],
];

/**
 * Parse an FTMS Indoor Bike Data notification (0x2AD2).
 * Returns only the fields the flags say are present. A packet that is shorter
 * than its flags announce never throws: the fields that fit are returned and
 * `truncated` is set.
 */
export function parseIndoorBikeData(dv) {
  if (!dv || dv.byteLength < 2) return { flags: 0, truncated: true };
  const flags = dv.getUint16(0, true);
  let o = 2;
  const out = { flags };
  for (const [bit, size, read, inverted] of BIKE_FIELDS) {
    const present = inverted ? !(flags & bit) : !!(flags & bit);
    if (!present) continue;
    if (o + size > dv.byteLength) { out.truncated = true; break; }
    Object.assign(out, read(dv, o));
    o += size;
  }
  return out;
}

/** Write to a characteristic; Bluefy and older engines only know writeValue(). */
export function writeCharacteristic(ch, bytes) {
  if (typeof ch.writeValueWithResponse === 'function') return ch.writeValueWithResponse(bytes);
  return ch.writeValue(bytes);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Retry a GATT operation a few times: some stacks report "busy" right after connecting. */
async function withRetry(fn, attempts = 3, delay = 250) {
  let last;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); } catch (err) { last = err; await wait(delay * (i + 1)); }
  }
  throw last;
}

const FEATURE_NAMES = [
  'avgSpeed', 'cadence', 'totalDistance', 'inclination', 'elevationGain', 'pace', 'stepCount',
  'resistance', 'strideCount', 'expendedEnergy', 'heartRate', 'met', 'elapsedTime', 'remainingTime',
  'power', 'forceOnBelt', 'userDataRetention',
];

/** Parse the Fitness Machine Feature characteristic (0x2ACC). */
export function parseFeatures(dv) {
  if (!dv || dv.byteLength < 4) return [];
  const bits = dv.getUint32(0, true);
  return FEATURE_NAMES.filter((_, i) => bits & (1 << i));
}

/** Live connection to a real FTMS bike. Emits 'data' and 'disconnect' events. */
// Vendor services seen on the MERACH S26S (nRF Connect). Only read in diagnostics
// mode, to learn what the bike sends besides FTMS. Web Bluetooth only grants access
// to services that are listed when the device is requested.
const VENDOR_SERVICES = [uuid(0xfff0), uuid(0xf8c0)];

const MERACH_DATA = uuid(0xfff1);

/**
 * MERACH vendor frames on FFF1 (reverse-engineered from an S26S, firmware 4.0.1.3):
 *   02 42 <state> <speed u16 /100> <resistance> <cadence u16> <?> <power u16 /10> <? u16> <xor> 03
 *   02 43 01 <seconds u16> <? u16> <distance? u16> <revolutions u16> <xor> 03
 * <xor> is the XOR of all bytes between the leading 02 and the checksum.
 * Unlike FTMS, these frames keep reporting while the bike's own session is
 * reset (state 0), and the revolution counter moves with every crank turn.
 */
export function parseMerachFrame(dv) {
  try {
    const n = dv?.byteLength || 0;
    if (n < 6 || dv.getUint8(0) !== 0x02 || dv.getUint8(n - 1) !== 0x03) return null;
    let x = 0;
    for (let i = 1; i < n - 2; i++) x ^= dv.getUint8(i);
    if (x !== dv.getUint8(n - 2)) return null;
    const type = dv.getUint8(1);
    if (type === 0x42 && n >= 15) {
      return {
        type: 'live',
        state: dv.getUint8(2),
        speed: dv.getUint16(3, true) / 100,
        resistance: dv.getUint8(5),
        cadence: dv.getUint16(6, true),
        power: Math.round(dv.getUint16(9, true) / 10),
      };
    }
    if (type === 0x43 && n >= 13) {
      return { type: 'counter', seconds: dv.getUint16(3, true), revolutions: dv.getUint16(9, true) };
    }
    return { type: 'other', code: type };
  } catch {
    return null;
  }
}

/**
 * Cadence from a crank revolution counter. Each new count is timestamped; the
 * cadence is taken over the last few revolutions (at most ~4 s), so it reacts
 * within about one crank turn instead of the bike's 4–10 s smoothing.
 */
export class RevolutionCadence {
  constructor() { this.marks = []; this.last = null; this.resetAt = 0; }
  update(revs, t) {
    if (this.last == null || revs < this.last || revs - this.last > 20) {
      // first value, counter reset or jump: start over
      if (this.last != null) this.resetAt = t;
      this.marks = [];
    } else if (revs > this.last) {
      this.marks.push({ revs, t });
      if (this.marks.length > 6) this.marks.shift();
    }
    this.last = revs;
  }
  /**
   * True shortly after the bike reset its counter (it does so on its own, even
   * while pedalling). A 0 then only means "not measured yet", not "stopped".
   */
  settling(t) { return !!this.resetAt && t - this.resetAt < 6000 && this.marks.length < 2; }

  /** Cadence in rpm at time t; 0 when the crank has stopped. */
  value(t) {
    const m = this.marks;
    if (m.length < 2) return 0;
    const lastGap = m[m.length - 1].t - m[m.length - 2].t;
    // No turn for 2× the last revolution time (at least 2.5 s): the crank stands still.
    if (t - m[m.length - 1].t > Math.max(2500, lastGap * 2)) return 0;
    let i = m.length - 1;
    while (i > 0 && m[m.length - 1].t - m[i - 1].t <= 4000 && m.length - i < 5) i--;
    const first = m[i], latest = m[m.length - 1];
    if (latest === first) return 0;
    let rpm = (60000 * (latest.revs - first.revs)) / (latest.t - first.t);
    // While the current turn takes longer than the average, let the value sink.
    const sinceLast = t - latest.t;
    const avgGap = (latest.t - first.t) / (latest.revs - first.revs);
    if (sinceLast > avgGap * 1.3) rpm = Math.min(rpm, 60000 / sinceLast);
    return Math.max(0, Math.min(200, Math.round(rpm)));
  }
}

const hex = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), (b) => b.toString(16).padStart(2, '0')).join(' ');
const shortId = (id) => (/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i.test(id) ? id.slice(4, 8).toUpperCase() : id.slice(0, 8));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * Packet log for diagnostics: keeps the last packets of every characteristic
 * with timestamps, plus per-characteristic counts and gaps.
 */
export class PacketLog {
  constructor(limit = 3000) { this.limit = limit; this.entries = []; this.stats = {}; this.started = Date.now(); this.lastHex = {}; }
  add(ch, value, parsed) {
    const t = Date.now();
    const st = this.stats[ch] || (this.stats[ch] = { count: 0, last: 0, gaps: [] });
    if (st.last) { st.gaps.push(t - st.last); if (st.gaps.length > 20) st.gaps.shift(); }
    st.count++;
    st.last = t;
    const h = value ? hex(value) : '';
    // Chatty channels repeat the same frame many times a second; keep only changes.
    const key = `${ch}:${h.slice(0, 5)}`;
    if (ch === 'FFF1' && this.lastHex[key] === h) return;
    this.lastHex[key] = h;
    this.push({ t, ch, hex: h, parsed });
  }
  note(text) { this.push({ t: Date.now(), ch: 'INFO', hex: '', parsed: text }); }
  push(entry) {
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.shift();
  }
  /** Median time between packets of one characteristic, in ms (0 if unknown). */
  interval(ch) { return median(this.stats[ch]?.gaps || []); }
  text(header = '') {
    const lines = this.entries.map((e) => {
      const time = ((e.t - this.started) / 1000).toFixed(3).padStart(9);
      const data = typeof e.parsed === 'string' ? e.parsed : e.parsed ? JSON.stringify(e.parsed) : '';
      return `${time}s ${e.ch.padEnd(8)} ${e.hex}${data ? `  → ${data}` : ''}`;
    });
    const stats = Object.entries(this.stats).map(([ch, st]) => `${ch}: ${st.count} packets, median gap ${median(st.gaps)} ms`);
    return [header, ...stats, '', ...lines].join('\n');
  }
}

/** Live connection to a real FTMS bike. Emits 'data' and 'disconnect' events. */
export class FtmsBike extends EventTarget {
  constructor({ diagnostics = false } = {}) {
    super();
    this.device = null;
    this.name = '';
    this.features = [];
    this.firmware = '';
    this.diagnostics = diagnostics;
    this.log = new PacketLog();
    this.merach = null; // { live, liveAt, counterAt, cadence: RevolutionCadence }
    this.lastStartAt = 0;
  }

  /** True while MERACH vendor frames with a revolution counter are arriving. */
  merachActive() { return !!this.merach && Date.now() - this.merach.counterAt < 3000; }

  static available() { return !!bluetoothApi(); }

  /** Typical time between Indoor Bike Data packets in ms; 1000 until measured. */
  typicalInterval() { return this.log.interval('2AD2') || 1000; }

  async connect() {
    const bt = bluetoothApi();
    if (!bt) throw new Error('no-bluetooth');
    this.device = await bt.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }],
      optionalServices: [DEVICE_INFO, ...VENDOR_SERVICES],
    });
    this.name = this.device.name || 'FTMS';
    this.log.note(`device ${this.name}, diagnostics ${this.diagnostics ? 'on' : 'off'}`);
    this.device.addEventListener('gattserverdisconnected', () => {
      clearInterval(this.merachTimer);
      this.log.note('disconnected');
      this.dispatchEvent(new Event('disconnect'));
    });
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(FTMS_SERVICE);

    try {
      const raw = await (await svc.getCharacteristic(CHAR.feature)).readValue();
      this.features = parseFeatures(raw);
      this.log.add('2ACC', raw, this.features.join(','));
    } catch { this.features = []; }

    try {
      const info = await server.getPrimaryService(DEVICE_INFO);
      const raw = await (await info.getCharacteristic(FIRMWARE_REV)).readValue();
      this.firmware = new TextDecoder().decode(raw.buffer).replace(/\0/g, '').trim();
    } catch { this.firmware = ''; }

    const data = await svc.getCharacteristic(CHAR.indoorBikeData);
    data.addEventListener('characteristicvaluechanged', (e) => {
      // A broken packet must never stop the stream: skip it and wait for the next one.
      try {
        const value = e.target?.value;
        if (!value) return;
        const parsed = parseIndoorBikeData(value);
        this.log.add('2AD2', value, parsed);
        this.dispatchEvent(new CustomEvent('data', { detail: this.mergeMerach(parsed) }));
      } catch (err) {
        console.warn('kadenz: skipped Indoor Bike Data packet', err);
      }
    });
    await withRetry(() => data.startNotifications());

    // Some bikes only stream after "Request Control" + "Start". Failures are harmless.
    try {
      const cp = await svc.getCharacteristic(CHAR.controlPoint);
      cp.addEventListener('characteristicvaluechanged', (e) => { if (e.target?.value) this.log.add('2AD9', e.target.value); });
      await withRetry(() => cp.startNotifications());
      await writeCharacteristic(cp, new Uint8Array([0x00]));
      await writeCharacteristic(cp, new Uint8Array([0x07]));
    } catch (err) {
      this.log.note(`control point not used: ${err?.message || err}`);
    }

    this.controlPoint = null;
    try { this.controlPoint = await svc.getCharacteristic(CHAR.controlPoint); } catch { /* optional */ }

    await this.listenToMerach(server);
    if (this.diagnostics) await this.listenToEverything(server, svc);
  }

  /**
   * MERACH channel: faster and more reliable cadence than FTMS. Missing on other
   * bikes, which is fine – then FTMS alone is used.
   */
  async listenToMerach(server) {
    let ch;
    try {
      ch = await (await server.getPrimaryService(VENDOR_SERVICES[0])).getCharacteristic(MERACH_DATA);
    } catch (err) {
      this.log.note(`no MERACH channel: ${err?.message || err}`);
      return;
    }
    this.merach = { live: null, liveAt: 0, counterAt: 0, cadence: new RevolutionCadence() };
    ch.addEventListener('characteristicvaluechanged', (e) => {
      try {
        const value = e.target?.value;
        if (!value) return;
        const frame = parseMerachFrame(value);
        this.log.add('FFF1', value, frame && frame.type !== 'other' ? frame : null);
        if (!frame) return;
        const now = Date.now();
        if (frame.type === 'live') { this.merach.live = frame; this.merach.liveAt = now; this.keepSessionRunning(frame); }
        if (frame.type === 'counter') { this.merach.counterAt = now; this.merach.cadence.update(frame.revolutions, now); }
      } catch (err) {
        console.warn('kadenz: skipped MERACH frame', err);
      }
    });
    try {
      await withRetry(() => ch.startNotifications());
      this.log.note('listening to MERACH FFF1');
    } catch (err) {
      this.merach = null;
      this.log.note(`MERACH FFF1 not usable: ${err?.message || err}`);
      return;
    }
    // Cadence from the crank counter, twice a second (FTMS only sends once a second).
    this.merachTimer = setInterval(() => {
      if (!this.merachActive()) return;
      const now = Date.now();
      const cadence = this.merach.cadence.value(now);
      // After a counter reset, stay quiet until two new turns are counted; the app holds the last value.
      if (cadence === 0 && this.merach.cadence.settling(now)) return;
      this.dispatchEvent(new CustomEvent('data', { detail: { cadence, exact: true } }));
    }, 500);
  }

  /** Replace FTMS values the bike only fills while its own session runs. */
  mergeMerach(d) {
    if (!this.merachActive()) return d;
    const out = { ...d };
    delete out.cadence; // comes from the revolution counter
    const live = Date.now() - this.merach.liveAt < 3000 ? this.merach.live : null;
    if (live) {
      if ('speed' in out || live.speed) out.speed = live.speed;
      if ('power' in out || live.power) out.power = live.power;
    }
    // The S26S reports total distance 0 all the time; let the app integrate speed instead.
    if (out.distance === 0) delete out.distance;
    if (live && live.state === 0 && out.kcal === 0) delete out.kcal;
    return out;
  }

  /**
   * The S26S resets its session after a couple of idle minutes (state 0), after
   * which FTMS only reports zeros. When the crank turns in that state, send
   * FTMS "Start" again – at most every 15 s.
   */
  keepSessionRunning(live) {
    if (live.state !== 0 || live.cadence <= 0 || !this.controlPoint) return;
    const now = Date.now();
    if (now - this.lastStartAt < 15000) return;
    this.lastStartAt = now;
    this.log.note('bike session idle while pedalling – sending FTMS start');
    writeCharacteristic(this.controlPoint, new Uint8Array([0x00]))
      .then(() => writeCharacteristic(this.controlPoint, new Uint8Array([0x07])))
      .catch((err) => this.log.note(`restart failed: ${err?.message || err}`));
  }

  /** Diagnostics: subscribe to every other notifying characteristic and log raw packets. */
  async listenToEverything(server, ftms) {
    const watch = async (service) => {
      let chars = [];
      try { chars = await service.getCharacteristics(); } catch (err) { this.log.note(`getCharacteristics failed: ${err?.message || err}`); return; }
      for (const ch of chars) {
        const id = shortId(ch.uuid);
        if (id === '2AD2' || id === '2AD9' || (id === 'FFF1' && this.merach)) continue;
        const p = ch.properties || {};
        if (!p.notify && !p.indicate) continue;
        ch.addEventListener('characteristicvaluechanged', (e) => { if (e.target?.value) this.log.add(id, e.target.value); });
        try { await withRetry(() => ch.startNotifications(), 2); this.log.note(`listening to ${id}`); } catch (err) { this.log.note(`${id}: ${err?.message || err}`); }
      }
    };
    await watch(ftms);
    for (const id of VENDOR_SERVICES) {
      try { await watch(await server.getPrimaryService(id)); } catch (err) { this.log.note(`service ${shortId(id)} not available: ${err?.message || err}`); }
    }
  }

  disconnect() {
    clearInterval(this.merachTimer);
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
  }
}

/**
 * Simulated bike for demo mode and testing without hardware.
 * Follows a target cadence with some noise, roughly like a rider would.
 */
export class SimulatedBike extends EventTarget {
  constructor() {
    super();
    this.name = 'Demo-Rad';
    this.features = ['cadence', 'totalDistance', 'resistance', 'expendedEnergy'];
    this.firmware = 'Demo';
    this.target = 85;
    this.cadence = 72;
    this.distance = 0;
    this.kcal = 0;
    this.resting = false;
    this.log = new PacketLog();
  }

  static available() { return true; }

  typicalInterval() { return 1000; }

  async connect() {
    await new Promise((r) => setTimeout(r, 900));
    this.timer = setInterval(() => this.tick(), 1000);
  }

  setTarget(rpm) { this.target = rpm; }
  setResting(resting) { this.resting = resting; }

  tick() {
    const goal = this.resting ? 0 : this.target;
    this.cadence += (goal - this.cadence) * 0.25 + (this.resting ? 0 : (Math.random() - 0.5) * 6);
    this.cadence = Math.max(0, this.cadence);
    const cadence = this.cadence < 3 ? 0 : Math.round(this.cadence);
    const speed = cadence * 0.3;
    this.distance += speed / 3.6;
    this.kcal += cadence / 520;
    const detail = { cadence, speed, distance: Math.round(this.distance), kcal: Math.round(this.kcal), resistance: 8 };
    this.log.add('SIM', null, detail);
    this.dispatchEvent(new CustomEvent('data', { detail }));
  }

  disconnect() {
    clearInterval(this.timer);
    this.dispatchEvent(new Event('disconnect'));
  }
}
