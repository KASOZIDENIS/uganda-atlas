// Organiser only: who contributed this week, and who contributed last week.
//   node scripts/weekly.mjs               (calendar weeks, Monday 00:00 to Sunday 24:00 East Africa Time)
//   node scripts/weekly.mjs sat           (weeks that start on Saturday, like the editathon itself)
//   node scripts/weekly.mjs mon 2         (also show the week before last, and so on: the number is how many weeks back)
// Counts the same edits as the leaderboard (edits that earn points or finish a task-list item), so the
// numbers add up with the board. Prints to the screen only. Nothing is written or published.
// Names are personal data: share them only as you would the private "Who is winning" tab.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBoard, buildContext, getParticipants, SMALL_LISTS } from '../editathon/board.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => JSON.parse(readFileSync(join(root, p), 'utf-8'));
const config = rd('editathon/config.json');
let manual = [];
try { manual = rd('editathon/participants.json').participants || []; } catch (e) { /* ignore */ }
const index = rd('editathon/tasks/index.json');
const loaded = {};
for (const l of index.lists) if (SMALL_LISTS.includes(l.id)) {
  loaded[l.id] = [];
  for (let n = 0; n < l.chunks; n++) loaded[l.id].push(...rd(`editathon/tasks/${l.id}.${n}.json`));
}
const ctx = buildContext(index, loaded);
const ua = { 'User-Agent': 'UgandaAtlasEditathon/1.0 (https://kasozidenis.github.io/uganda-atlas/; wikimedia community user group uganda)' };
const fetchFn = url => fetch(url, { headers: ua });

const startDay = (process.argv[2] || 'mon').toLowerCase() === 'sat' ? 6 : 1;   // 0 = Sunday
const back = Math.max(1, parseInt(process.argv[3], 10) || 1);                  // how many past weeks to show besides this one
const EAT = 3 * 3600 * 1000;                                                    // East Africa Time = UTC+3, no daylight saving
const now = new Date();
const local = new Date(now.getTime() + EAT);
const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - EAT;   // today 00:00 EAT as a UTC instant
const sinceStart = (local.getUTCDay() - startDay + 7) % 7;
const thisStart = midnight - sinceStart * 86400000;
const cfgStart = new Date(config.start).getTime(), cfgEnd = new Date(config.end).getTime();
const fmt = ms => new Date(ms + EAT).toISOString().slice(0, 10);

const weeks = [];
for (let k = 0; k <= back; k++) {
  const s = thisStart - k * 7 * 86400000, e = s + 7 * 86400000;
  const start = Math.max(s, cfgStart), end = Math.min(e, cfgEnd, k === 0 ? now.getTime() : e);
  if (start >= end) continue;
  weeks.push({ label: k === 0 ? 'This week' : k === 1 ? 'Last week' : `${k} weeks ago`, start, end, shownEnd: e - 86400000 });
}

const { users } = await getParticipants(config, fetchFn, manual);
console.log(`${users.length} participants. Weeks are ${startDay === 6 ? 'Saturday' : 'Monday'} to ${startDay === 6 ? 'Friday' : 'Sunday'}, East Africa Time.\n`);
const result = [];
for (const w of weeks) {
  const board = await computeBoard({ config: { ...config, start: new Date(w.start).toISOString(), end: new Date(w.end).toISOString() }, users, ctx, fetchFn, now: new Date(w.end) });
  const active = board.users.filter(u => u.edits > 0);
  result.push({ w, active });
  console.log(`== ${w.label}: ${fmt(w.start)} to ${fmt(w.shownEnd)}${w.label === 'This week' ? ' (so far)' : ''}: ${active.length} contributors, ${board.totals.edits} counted edits`);
  active.forEach((u, i) => console.log(`   ${String(i + 1).padStart(3)}. ${u.user.padEnd(30)} ${String(u.edits).padStart(5)} edits  ${String(u.points).padStart(5)} pts  last ${u.last ? u.last.slice(0, 10) : ''}`));
  if (board.errors.length) console.log('   errors: ' + board.errors.join('; '));
  console.log('');
}
if (result.length >= 2) {
  const [a, b] = result, inA = new Set(a.active.map(u => u.user.toLowerCase())), inB = new Set(b.active.map(u => u.user.toLowerCase()));
  const names = (set, src) => src.active.filter(u => set(u.user.toLowerCase())).map(u => u.user);
  console.log(`Active in both ${a.w.label.toLowerCase()} and ${b.w.label.toLowerCase()}: ${names(n => inB.has(n), a).length}`);
  console.log(`New this week (not active ${b.w.label.toLowerCase()}): ${names(n => !inB.has(n), a).join(', ') || 'none'}`);
  console.log(`Active ${b.w.label.toLowerCase()} but not yet this week: ${names(n => !inA.has(n), b).join(', ') || 'none'}`);
}
