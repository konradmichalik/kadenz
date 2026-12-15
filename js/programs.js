// Training programs built from phases with a target cadence range.

export const PHASE_TYPES = {
  warm:   { name: 'Einrollen', color: '#b79cff', lo: 65, hi: 75, knob: 4 },
  base:   { name: 'Grundlage', color: '#c8f53c', lo: 80, hi: 90, knob: 6 },
  tempo:  { name: 'Tempo', color: '#ff9f5a', lo: 90, hi: 100, knob: 8 },
  sprint: { name: 'Sprint', color: '#ff6b8b', lo: 100, hi: 115, knob: 10 },
  rec:    { name: 'Erholung', color: '#7db4ff', lo: 70, hi: 80, knob: 4 },
  cool:   { name: 'Ausrollen', color: '#8fe3cf', lo: 60, hi: 70, knob: 3 },
};

// Each phase: [type, minutes, optional {lo, hi}]. "fixed" phases keep their length when scaling.
const P = (type, min, extra = {}) => ({ type, min, ...extra });

export const PROGRAMS = [
  {
    id: 'int30', title: 'Intervalle', baseMinutes: 30, scalable: true,
    meta: '8 Phasen · bis 115 rpm',
    phases: [P('warm', 5, { fixed: true }), P('base', 6), P('tempo', 4), P('sprint', 1, { fixed: true }), P('rec', 3),
      P('sprint', 1, { fixed: true }), P('base', 5), P('cool', 5, { fixed: true })],
  },
  {
    id: 'pyr40', title: 'Pyramide', baseMinutes: 40, scalable: true,
    meta: '70 → 110 → 70 rpm',
    phases: [P('warm', 5, { fixed: true }), P('base', 5, { lo: 78, hi: 85 }), P('base', 5, { lo: 85, hi: 92 }),
      P('tempo', 5), P('sprint', 3, { lo: 102, hi: 112 }), P('tempo', 5), P('base', 5, { lo: 85, hi: 92 }),
      P('rec', 2), P('cool', 5, { fixed: true })],
  },
  {
    id: 'base45', title: 'Grundlage', baseMinutes: 45, scalable: true,
    meta: 'ruhig 80–90 rpm',
    phases: [P('warm', 5, { fixed: true }), P('base', 35), P('cool', 5, { fixed: true })],
  },
  {
    id: 'tabata', title: 'Tabata', baseMinutes: 14, scalable: false,
    meta: '8 × 20 s über 110 rpm, 10 s locker',
    phases: [
      P('warm', 5, { fixed: true }),
      ...Array.from({ length: 8 }, () => [P('sprint', 20 / 60, { lo: 110, hi: 130, fixed: true }), P('rec', 10 / 60, { lo: 60, hi: 80, fixed: true })]).flat(),
      P('cool', 5, { fixed: true }),
    ],
  },
  {
    id: 'ladder', title: 'Kadenz-Treppe', baseMinutes: 37, scalable: false,
    meta: 'alle 3 min +5 rpm',
    phases: [
      P('warm', 5, { fixed: true }),
      ...[70, 75, 80, 85, 90, 95, 100, 105, 110].map((lo) => P(lo >= 100 ? 'sprint' : lo >= 90 ? 'tempo' : lo >= 80 ? 'base' : 'rec', 3, { lo, hi: lo + 5, fixed: true })),
      P('cool', 5, { fixed: true }),
    ],
  },
];

export const FREE_RIDE = { id: 'free', title: 'Frei fahren', meta: 'ohne Vorgabe', phases: [], free: true };

export function findProgram(id) {
  return PROGRAMS.find((p) => p.id === id) || (id === 'free' ? FREE_RIDE : PROGRAMS[0]);
}

/**
 * Build the concrete phase list for a program, a duration in minutes and an
 * intensity level (0 = easy, 1 = normal, 2 = hard). Durations are in seconds.
 */
export function buildPlan(program, minutes, level = 1) {
  if (program.free) return [];
  const shift = (level - 1) * 5;
  const fixedMin = program.phases.filter((p) => p.fixed).reduce((a, p) => a + p.min, 0);
  const flexMin = program.phases.filter((p) => !p.fixed).reduce((a, p) => a + p.min, 0);
  const target = program.scalable ? minutes : program.baseMinutes;
  const scale = flexMin > 0 ? Math.max(0.2, (target - fixedMin) / flexMin) : 1;

  let start = 0;
  return program.phases.map((p) => {
    const t = PHASE_TYPES[p.type];
    const minutesNow = p.fixed ? p.min : Math.max(0.5, Math.round(p.min * scale * 2) / 2);
    const seconds = Math.round(minutesNow * 60);
    const phase = {
      type: p.type,
      name: t.name,
      color: t.color,
      lo: (p.lo ?? t.lo) + shift,
      hi: (p.hi ?? t.hi) + shift,
      knob: Math.max(1, t.knob + (level - 1)),
      start,
      end: start + seconds,
      seconds,
    };
    start += seconds;
    return phase;
  });
}

export function planSeconds(plan) {
  return plan.length ? plan[plan.length - 1].end : 0;
}

export function phaseAt(plan, t) {
  if (!plan.length) return -1;
  const i = plan.findIndex((p) => t >= p.start && t < p.end);
  return i === -1 ? plan.length - 1 : i;
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
