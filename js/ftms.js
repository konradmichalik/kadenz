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
export class FtmsBike extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.name = '';
    this.features = [];
    this.firmware = '';
  }

  static available() { return !!bluetoothApi(); }

  async connect() {
    const bt = bluetoothApi();
    if (!bt) throw new Error('no-bluetooth');
    this.device = await bt.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }],
      optionalServices: [DEVICE_INFO],
    });
    this.name = this.device.name || 'FTMS';
    this.device.addEventListener('gattserverdisconnected', () => {
      this.dispatchEvent(new Event('disconnect'));
    });
    const server = await this.device.gatt.connect();
    const svc = await server.getPrimaryService(FTMS_SERVICE);

    try {
      this.features = parseFeatures(await (await svc.getCharacteristic(CHAR.feature)).readValue());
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
        this.dispatchEvent(new CustomEvent('data', { detail: parseIndoorBikeData(value) }));
      } catch (err) {
        console.warn('kadenz: skipped Indoor Bike Data packet', err);
      }
    });
    await withRetry(() => data.startNotifications());

    // Some bikes only stream after "Request Control" + "Start". Failures are harmless.
    try {
      const cp = await svc.getCharacteristic(CHAR.controlPoint);
      await withRetry(() => cp.startNotifications());
      await writeCharacteristic(cp, new Uint8Array([0x00]));
      await writeCharacteristic(cp, new Uint8Array([0x07]));
    } catch (err) {
      console.info('kadenz: control point not used', err);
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
  }

  static available() { return true; }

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
    this.dispatchEvent(new CustomEvent('data', {
      detail: { cadence, speed, distance: Math.round(this.distance), kcal: Math.round(this.kcal), resistance: 8 },
    }));
  }

  disconnect() {
    clearInterval(this.timer);
    this.dispatchEvent(new Event('disconnect'));
  }
}
