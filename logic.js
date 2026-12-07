// Pure game rules: dates, XP, streak. No DOM, so `node logic.js` self-checks it.
const XP_MEAL = 10, XP_WATER = 5, WATER_MAX = 8, XP_PROTEIN = 15;

const iso = d => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const weekStart = s => { const d = parse(s); return addDays(s, -((d.getDay() + 6) % 7)); }; // Monday

const totals = day => (day ? day.meals : []).reduce((t, m) => ({
  kcal: t.kcal + (m.kcal || 0), p: t.p + (m.p || 0), c: t.c + (m.c || 0), f: t.f + (m.f || 0) }), { kcal: 0, p: 0, c: 0, f: 0 });
// Bonus XP once the day's protein target is reached.
const dayXp = (day, proteinTarget = 0) => day ? day.meals.length * XP_MEAL + Math.min(day.water || 0, WATER_MAX) * XP_WATER
  + (proteinTarget && totals(day).p >= proteinTarget ? XP_PROTEIN : 0) : 0;
const hasMeal = (days, s) => !!(days[s] && days[s].meals.length);

// Days in a row with a meal logged. Today doesn't break it until it's over.
// One missed day per Mon–Sun week is forgiven (a "streak freeze").
// ponytail: freezes are derived from history, not earned/stored; add a freeze inventory if it should be a reward.
function streak(days, today) {
  let d = hasMeal(days, today) ? today : addDays(today, -1);
  let n = 0;
  const frozen = new Set();
  for (let i = 0; i < 3660; i++, d = addDays(d, -1)) {
    if (hasMeal(days, d)) { n++; continue; }
    const wk = weekStart(d);
    if (n === 0 || frozen.has(wk) || !hasMeal(days, addDays(d, -1))) break;
    frozen.add(wk);
  }
  return n;
}

const weekXp = (days, today, proteinTarget) => {
  let total = 0;
  for (let d = weekStart(today); d <= today; d = addDays(d, 1)) total += dayXp(days[d], proteinTarget);
  return total;
};

const Logic = { XP_MEAL, XP_WATER, WATER_MAX, XP_PROTEIN, totals, iso, addDays, weekStart, dayXp, streak, weekXp };
if (typeof module !== 'undefined') module.exports = Logic; else window.Logic = Logic;

if (typeof require !== 'undefined' && require.main === module) {
  const assert = require('assert');
  const m = { meals: [{}] }, days = {};
  const T = '2026-12-09'; // Wednesday
  assert.strictEqual(streak(days, T), 0);
  days['2026-12-08'] = m; days['2026-12-07'] = m;
  assert.strictEqual(streak(days, T), 2, 'today not logged yet keeps streak');
  days[T] = m;
  assert.strictEqual(streak(days, T), 3);
  days['2026-12-05'] = m; // 12-06 (Sun) missed: freeze in week of 11-30
  assert.strictEqual(streak(days, T), 4, 'one missed day frozen');
  days['2026-12-03'] = m; // 12-04 missed too, same week: no second freeze
  assert.strictEqual(streak(days, T), 4, 'second miss same week breaks');
  assert.strictEqual(weekStart(T), '2026-12-07');
  assert.strictEqual(dayXp({ meals: [{}, {}], water: 12 }), 2 * 10 + 8 * 5);
  assert.strictEqual(weekXp(days, T), 30);
  const lunch = { meals: [{ kcal: 600, p: 40, c: 50, f: 20 }, { kcal: 200, p: 30 }], water: 1 };
  assert.deepStrictEqual(totals(lunch), { kcal: 800, p: 70, c: 50, f: 20 });
  assert.strictEqual(dayXp(lunch, 60), 20 + 5 + 15, 'protein bonus');
  assert.strictEqual(dayXp(lunch, 100), 25, 'no bonus under target');
  console.log('logic ok');
}
