const paths = {
  person:
    "M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  score: "M4 4h16v16H4zM8 15v-3m4 3V8m4 7v-5",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  bp: "M12 21 3.5 12C-2 5 7 0 12 6c5-6 14-1 8.5 6L12 21M5 11h4l2-3 2 6 2-3h4",
  oxygen: "M12 2C10 6 5 10 5 14a7 7 0 0 0 14 0c0-4-5-8-7-12M9 14q0 3 3 3",
  respiration:
    "M12 2v9m0-2-5 6m5-6 5 6M9 7C5 5 1 15 2 19q1 4 7 0V7m6 0c4-2 8 8 7 12q-1 4-7 0V7",
  walk: "M16 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0M5 13l2-4 5-2 4 5h4M12 7l-2 7 5 3 1 5M10 14l-2 5-4 2",
  calendar: "M3 5h18v16H3zM3 10h18M7 3v4m10-4v4m-9 8 3 3 5-5",
};
export function icon(name: keyof typeof paths) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

const hemisphere = `
<path d="M96 35C96 12 64 10 60 31C42 27 30 42 32 56C17 60 13 80 23 91C7 107 17 128 31 131C28 150 44 163 58 161C66 188 96 184 96 165Z"/>
<path d="M60 31q-2 17 15 21t10 21M32 56q16-3 19 14t20 12M23 91q21 11 26-10M31 131q-1-16 14-18t17-20M58 161q4-19-11-24M96 100q-20-7-22 10t-15 12M96 144q-11-13-21-3t-2 21M96 79q-6 7-17 5M96 51q-12-1-13-11"/>
<g fill="#81ded2" stroke="none"><circle cx="51" cy="70" r="3"/><circle cx="74" cy="110" r="3"/><circle cx="60" cy="31" r="3"/><circle cx="58" cy="161" r="3"/></g>`;
export const brain = `<svg class="brain" viewBox="0 0 240 240" aria-hidden="true" fill="none" stroke="currentColor">
<circle cx="120" cy="120" r="118" stroke-dasharray="2 6"/><circle cx="120" cy="120" r="105" opacity=".35"/>
<g transform="translate(20 21)" stroke-width="2.3" stroke-linecap="round">${hemisphere}<g transform="translate(200 0) scale(-1 1)">${hemisphere}</g></g></svg>`;
