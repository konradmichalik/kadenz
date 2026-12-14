// Minimal FIT activity encoder (indoor cycling) for Strava, Garmin Connect & co.
// Spec: Garmin FIT SDK. Writes file_id, event, record, lap, session and activity messages.

const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in Unix seconds

const T = { enum: 0x00, uint8: 0x02, uint16: 0x84, uint32: 0x86, uint32z: 0x8c };
const SIZE = { 0x00: 1, 0x02: 1, 0x84: 2, 0x86: 4, 0x8c: 4 };
const INVALID = { 0x00: 0xff, 0x02: 0xff, 0x84: 0xffff, 0x86: 0xffffffff, 0x8c: 0 };

const CRC_TABLE = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401,
  0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];

export function fitCrc(bytes, crc = 0) {
  for (const b of bytes) {
    let tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[b & 0xf];
    tmp = CRC_TABLE[crc & 0xf];
    crc = (crc >> 4) & 0x0fff;
    crc = crc ^ tmp ^ CRC_TABLE[(b >> 4) & 0xf];
  }
  return crc;
}

// Message definitions: [fieldNum, baseType]
const MESSAGES = {
  file_id: { num: 0, fields: [[0, T.enum], [1, T.uint16], [2, T.uint16], [3, T.uint32z], [4, T.uint32]] },
  event: { num: 21, fields: [[253, T.uint32], [0, T.enum], [1, T.enum]] },
  record: { num: 20, fields: [[253, T.uint32], [5, T.uint32], [6, T.uint16], [4, T.uint8], [7, T.uint16]] },
  lap: { num: 19, fields: [[253, T.uint32], [2, T.uint32], [7, T.uint32], [8, T.uint32], [9, T.uint32], [17, T.uint8], [11, T.uint16], [0, T.enum], [1, T.enum], [25, T.enum], [39, T.enum]] },
  session: { num: 18, fields: [[253, T.uint32], [2, T.uint32], [7, T.uint32], [8, T.uint32], [9, T.uint32], [18, T.uint8], [19, T.uint8], [11, T.uint16], [0, T.enum], [1, T.enum], [5, T.enum], [6, T.enum], [25, T.uint16], [26, T.uint16]] },
  activity: { num: 34, fields: [[253, T.uint32], [0, T.uint32], [1, T.uint16], [2, T.enum], [3, T.enum], [4, T.enum], [5, T.uint32]] },
};

class Writer {
  constructor() { this.bytes = []; this.local = new Map(); }
  u8(v) { this.bytes.push(v & 0xff); }
  u16(v) { this.u8(v); this.u8(v >> 8); }
  u32(v) { this.u16(v & 0xffff); this.u16(Math.floor(v / 65536)); }
  value(type, v) {
    const val = v === undefined || v === null || Number.isNaN(v) ? INVALID[type] : Math.round(v);
    if (SIZE[type] === 1) this.u8(val);
    else if (SIZE[type] === 2) this.u16(val);
    else this.u32(val >>> 0);
  }
  define(name) {
    if (this.local.has(name)) return this.local.get(name);
    const localNum = this.local.size;
    const m = MESSAGES[name];
    this.u8(0x40 | localNum); // definition header
    this.u8(0); this.u8(0); // reserved, little endian
    this.u16(m.num);
    this.u8(m.fields.length);
    for (const [num, type] of m.fields) { this.u8(num); this.u8(SIZE[type]); this.u8(type); }
    this.local.set(name, localNum);
    return localNum;
  }
  message(name, values) {
    const localNum = this.define(name);
    this.u8(localNum);
    for (const [num, type] of MESSAGES[name].fields) this.value(type, values[num]);
  }
}

const fitTime = (ms) => Math.floor(ms / 1000) - FIT_EPOCH;

/**
 * ride: { startedAt: ms, samples: [{ ts: ms, cadence, speed (km/h), power, distance (m) }],
 *         movingSeconds, distance (m), kcal, avgCadence, maxCadence }
 * Returns a Uint8Array with the .fit file.
 */
export function encodeFit(ride) {
  const w = new Writer();
  const start = fitTime(ride.startedAt);
  const last = ride.samples.length ? ride.samples[ride.samples.length - 1].ts : ride.startedAt;
  const end = fitTime(last);
  const elapsedMs = (end - start) * 1000;
  const timerMs = ride.movingSeconds * 1000;

  w.message('file_id', { 0: 4, 1: 255, 2: 0, 3: (ride.startedAt / 1000) >>> 0, 4: start });
  w.message('event', { 253: start, 0: 0, 1: 0 }); // timer start
  for (const s of ride.samples) {
    w.message('record', {
      253: fitTime(s.ts),
      5: s.distance * 100,
      6: (s.speed / 3.6) * 1000,
      4: s.cadence,
      7: s.power,
    });
  }
  w.message('event', { 253: end, 0: 0, 1: 4 }); // timer stop_all
  w.message('lap', {
    253: end, 2: start, 7: elapsedMs, 8: timerMs, 9: ride.distance * 100,
    17: ride.avgCadence, 11: ride.kcal, 0: 9, 1: 1, 25: 2, 39: 6,
  });
  w.message('session', {
    253: end, 2: start, 7: elapsedMs, 8: timerMs, 9: ride.distance * 100,
    18: ride.avgCadence, 19: ride.maxCadence, 11: ride.kcal, 0: 8, 1: 1, 5: 2, 6: 6, 25: 0, 26: 1,
  });
  const tzOffset = -new Date(ride.startedAt).getTimezoneOffset() * 60;
  w.message('activity', { 253: end, 0: timerMs, 1: 1, 2: 0, 3: 26, 4: 1, 5: end + tzOffset });

  const data = w.bytes;
  const h = new DataView(new ArrayBuffer(14));
  h.setUint8(0, 14);
  h.setUint8(1, 0x20);
  h.setUint16(2, 2132, true);
  h.setUint32(4, data.length, true);
  [0x2e, 0x46, 0x49, 0x54].forEach((c, i) => h.setUint8(8 + i, c));
  const headBytes = Array.from(new Uint8Array(h.buffer, 0, 12));
  h.setUint16(12, fitCrc(headBytes), true);

  const out = new Uint8Array(14 + data.length + 2);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(data, 14);
  const crc = fitCrc(out.subarray(0, 14 + data.length));
  out[14 + data.length] = crc & 0xff;
  out[15 + data.length] = crc >> 8;
  return out;
}
