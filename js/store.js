// Local persistence: settings and ride history (summaries) in localStorage.
// Samples of the most recent rides are kept separately for FIT export (about 100 KB per half-hour ride).
const KEEP_SAMPLES = 5;

const KEY = 'kadenz.v1';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function write(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { return false; }
}

export const store = {
  get settings() {
    return { programId: 'int30', minutes: 30, level: 1, sound: true, ...(read().settings || {}) };
  },
  saveSettings(patch) {
    const data = read();
    data.settings = { ...this.settings, ...patch };
    write(data);
  },
  get rides() { return read().rides || []; },
  addRide(summary, samples) {
    const data = read();
    data.rides = [summary, ...(data.rides || [])].slice(0, 100);
    const legacy = data.lastSamples ? [data.lastSamples] : [];
    delete data.lastSamples;
    let kept = [{ id: summary.id, samples }, ...(data.samples || legacy)].slice(0, KEEP_SAMPLES);
    // On a full storage, drop the oldest samples first; the summary itself must always survive.
    while (!write({ ...data, samples: kept }) && kept.length) kept = kept.slice(0, -1);
  },
  samplesFor(id) {
    const data = read();
    return [...(data.samples || []), ...(data.lastSamples ? [data.lastSamples] : [])].find((s) => s.id === id)?.samples ?? null;
  },
  bestInZone(programId, excludeId) {
    return this.rides
      .filter((r) => r.programId === programId && r.id !== excludeId && r.inZonePct != null)
      .reduce((best, r) => Math.max(best, r.inZonePct), -1);
  },
};
