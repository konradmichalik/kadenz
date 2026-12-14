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

/**
 * Parse an FTMS Indoor Bike Data notification (0x2AD2).
 * Returns only the fields the flags say are present.
 */
export function parseIndoorBikeData(dv) {
  const flags = dv.getUint16(0, true);
  let o = 2;
  const out = { flags };
  // Bit 0 "More Data" is inverted: 0 means instantaneous speed is present.
  if (!(flags & 0x0001)) { out.speed = dv.getUint16(o, true) / 100; o += 2; }
  if (flags & 0x0002) { out.avgSpeed = dv.getUint16(o, true) / 100; o += 2; }
  if (flags & 0x0004) { out.cadence = dv.getUint16(o, true) / 2; o += 2; }
  if (flags & 0x0008) { out.avgCadence = dv.getUint16(o, true) / 2; o += 2; }
  if (flags & 0x0010) { out.distance = dv.getUint16(o, true) + (dv.getUint8(o + 2) << 16); o += 3; }
  if (flags & 0x0020) { out.resistance = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0040) { out.power = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0080) { out.avgPower = dv.getInt16(o, true); o += 2; }
  if (flags & 0x0100) {
    out.kcal = dv.getUint16(o, true);
    out.kcalPerHour = dv.getUint16(o + 2, true);
    out.kcalPerMinute = dv.getUint8(o + 4);
    o += 5;
  }
  if (flags & 0x0200) { out.heartRate = dv.getUint8(o); o += 1; }
  if (flags & 0x0400) { out.met = dv.getUint8(o) / 10; o += 1; }
  if (flags & 0x0800) { out.elapsed = dv.getUint16(o, true); o += 2; }
  if (flags & 0x1000) { out.remaining = dv.getUint16(o, true); o += 2; }
  return out;
}

const FEATURE_NAMES = [
  'avgSpeed', 'cadence', 'totalDistance', 'inclination', 'elevationGain', 'pace', 'stepCount',
  'resistance', 'strideCount', 'expendedEnergy', 'heartRate', 'met', 'elapsedTime', 'remainingTime',
  'power', 'forceOnBelt', 'userDataRetention',
];

/** Parse the Fitness Machine Feature characteristic (0x2ACC). */
export function parseFeatures(dv) {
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
      this.dispatchEvent(new CustomEvent('data', { detail: parseIndoorBikeData(e.target.value) }));
    });
    await data.startNotifications();

    // Some bikes only stream after "Request Control" + "Start". Failures are harmless.
    try {
      const cp = await svc.getCharacteristic(CHAR.controlPoint);
      await cp.startNotifications();
      await cp.writeValueWithResponse(new Uint8Array([0x00]));
      await cp.writeValueWithResponse(new Uint8Array([0x07]));
    } catch { /* optional */ }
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
