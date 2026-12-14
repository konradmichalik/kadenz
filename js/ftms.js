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

const hex = (dv) => Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength), (b) => b.toString(16).padStart(2, '0')).join(' ');
const shortId = (id) => (/^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i.test(id) ? id.slice(4, 8).toUpperCase() : id.slice(0, 8));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * Packet log for diagnostics: keeps the last packets of every characteristic
 * with timestamps, plus per-characteristic counts and gaps.
 */
export class PacketLog {
  constructor(limit = 600) { this.limit = limit; this.entries = []; this.stats = {}; this.started = Date.now(); }
  add(ch, value, parsed) {
    const t = Date.now();
    const st = this.stats[ch] || (this.stats[ch] = { count: 0, last: 0, gaps: [] });
    if (st.last) { st.gaps.push(t - st.last); if (st.gaps.length > 20) st.gaps.shift(); }
    st.count++;
    st.last = t;
    this.push({ t, ch, hex: value ? hex(value) : '', parsed });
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
  }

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
        this.dispatchEvent(new CustomEvent('data', { detail: parsed }));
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

    if (this.diagnostics) await this.listenToEverything(server, svc);
  }

  /** Diagnostics: subscribe to every other notifying characteristic and log raw packets. */
  async listenToEverything(server, ftms) {
    const watch = async (service) => {
      let chars = [];
      try { chars = await service.getCharacteristics(); } catch (err) { this.log.note(`getCharacteristics failed: ${err?.message || err}`); return; }
      for (const ch of chars) {
        const id = shortId(ch.uuid);
        if (id === '2AD2' || id === '2AD9') continue;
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
