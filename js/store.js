// Local persistence: settings and ride history (summaries) in localStorage.
// The samples of the most recent ride are kept separately for FIT export.

const KEY = 'kadenz.v1';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function write(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or unavailable */ }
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
    data.lastSamples = { id: summary.id, samples };
    write(data);
  },
  samplesFor(id) {
    const s = read().lastSamples;
    return s && s.id === id ? s.samples : null;
  },
  bestInZone(programId, excludeId) {
    return this.rides
      .filter((r) => r.programId === programId && r.id !== excludeId && r.inZonePct != null)
      .reduce((best, r) => Math.max(best, r.inZonePct), -1);
  },
};
