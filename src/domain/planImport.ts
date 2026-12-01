import { blankItem, DEFAULT_NOTIFY, planSchema, WEEKDAYS, type Plan, type PlanDay, type PlanItem, type PlanKind, type PlanSchedule } from './plans';
import type { IsoDate, LocalTime } from './types';

/**
 * Turns whatever someone has — a ChatGPT answer, a coach's PDF copied as text, a spreadsheet saved
 * as CSV, a Markdown table, or Daybook's own export — into a plan. It never throws: anything it
 * can't place becomes a plain item, and anything it guessed is listed in `notes` for the preview.
 */

export interface ParsedPlan {
  name: string;
  kind: PlanKind;
  schedule: PlanSchedule;
  days: PlanDay[];
  notes: string;
  waterGoal: number | null;
  /** Human-readable notes about guesses, shown in the preview. */
  warnings: string[];
}

export const MAX_IMPORT_BYTES = 500_000;

let seq = 0;
const uid = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------------------------------------------------------------- patterns

const WEEKDAY_RE = /^(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b\.?/i;
const WEEKDAY_INDEX: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const CYCLE_RE = /^(?:week\s*\d+\s*[,·-]?\s*)?(day|session|workout|training\s+day|phase)\s*(\d{1,2}|[a-f])\b/i;
const DAILY_RE = /^(every\s*day|daily|each\s+day|all\s+days)\b/i;
const MEAL_RE = /^(breakfast|brunch|lunch|dinner|supper|tea|dessert|(?:morning|afternoon|evening|late|bedtime)\s+snack|snacks?(?:\s*\d)?|pre[- ]?workout(?:\s+(?:meal|snack))?|post[- ]?workout(?:\s+(?:meal|snack|shake))?|meal\s*\d{1,2}|second\s+breakfast)\b/i;
const BULLET_RE = /^\s*(?:[-*•·–—+]|\d{1,2}[.)]|[a-z][.)]|\[[ xX]?\])\s+/;
const REST_RE = /\b(rest(?:\s+day)?|recovery(?:\s+day)?|off(?:\s+day)?|day\s+off)\b/i;

const WORKOUT_WORDS = /\b(sets?|reps?|\d+\s*[x×]\s*\d+|squat|deadlift|bench|press|row|curl|lunge|plank|push[- ]?ups?|pull[- ]?ups?|chin[- ]?ups?|dips?|burpees?|run|jog|walk|cycle|swim|cardio|stretch|mobility|warm[- ]?up|cool[- ]?down|hiit|amrap|rpe|kg|lbs?|treadmill|bike|rower|hamstring|glute|core|abs|crunch|bridge|raise|extension|fly|pulldown|workout|exercise|circuit|yoga)\b/gi;
const DIET_WORDS = /\b(breakfast|lunch|dinner|snack|meal|kcal|calories|protein|carbs?|fat|eggs?|oats?|oatmeal|chicken|beef|fish|salmon|tuna|tofu|rice|pasta|bread|toast|salad|yoghurt|yogurt|fruit|banana|apple|berries|vegetables?|veg|beans|lentils|cheese|milk|nuts|avocado|potato|smoothie|wrap|sandwich|soup|water|cups?|tbsp|tsp|grams?)\b/gi;

// ---------------------------------------------------------------- small helpers

const clean = (s: string) =>
  s
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const pad = (n: number) => String(n).padStart(2, '0');

/** "7:30", "7.30am", "19:00", "6pm", "at 6 pm" → "HH:MM". */
export function parseTime(s: string): { time: LocalTime; rest: string } | null {
  const re = /(?:^|[\s(@–—-])(?:at\s+|@\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=$|[\s),:;–—-])/i;
  for (let from = 0; from < s.length; ) {
    const m = re.exec(s.slice(from));
    if (!m) return null;
    const [whole, hs, ms, ap] = m;
    const start = from + m.index;
    from = start + whole.length;
    if (!ms && !ap) continue; // a bare number is a quantity, not a time
    let h = Number(hs);
    const min = ms ? Number(ms) : 0;
    if (min > 59 || h > 23) continue;
    if (ap) {
      if (h < 1 || h > 12) continue;
      const pm = /^p/i.test(ap);
      h = (h % 12) + (pm ? 12 : 0);
    }
    // Ignore things like "3.5" that are amounts: decimals need a 2-digit minute part (handled) and no unit after.
    const after = s.slice(from, from + 6);
    if (!ap && /^\s*(kg|lbs?|g\b|km|min|mi|reps?|sets?|x\b)/i.test(after)) continue;
    const rest = (s.slice(0, start) + ' ' + s.slice(from)).replace(/\(\s*\)/g, '');
    return { time: `${pad(h)}:${pad(min)}`, rest: clean(rest) };
  }
  return null;
}

interface Extracted {
  text: string;
  sets: number | null;
  reps: string | null;
  load: string | null;
  duration: string | null;
  restSec: number | null;
  kcal: number | null;
  protein: number | null;
}

/** Pulls numbers out of an exercise or meal line and returns what's left. */
export function extract(line: string): Extracted {
  let t = ` ${line} `;
  const take = (re: RegExp) => {
    const m = re.exec(t);
    if (m) t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
    return m;
  };
  let sets: number | null = null;
  let reps: string | null = null;
  const sxr = take(/(\d{1,2})\s*(?:sets?\s*)?[x×*]\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?|amrap|max|failure)(?:\s*reps?)?(?:\s*(?:each|per)\s*(?:side|leg|arm))?/i) ?? take(/(\d{1,2})\s*sets?\s*(?:of\s*)?(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*(?:reps?)?/i);
  if (sxr) {
    sets = Number(sxr[1]);
    reps = sxr[2]!.replace(/\s+/g, '').replace('–', '-').toUpperCase() === 'AMRAP' ? 'AMRAP' : sxr[2]!.replace(/\s+/g, '').replace('–', '-');
  } else {
    const s = take(/\b(\d{1,2})\s*sets?\b/i);
    if (s) sets = Number(s[1]);
    const r = take(/\b(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\s*reps?\b/i);
    if (r) reps = r[1]!.replace(/\s+/g, '').replace('–', '-');
  }
  const rest = take(/\(?\brest\s*:?\s*(\d{1,3})\s*(s|sec|secs|seconds|m|min|mins|minutes)\b\)?/i);
  const restSec = rest ? Number(rest[1]) * (/^m/i.test(rest[2]!) ? 60 : 1) : null;
  const loadM = take(/@?\s*(\d{1,4}(?:\.\d+)?)\s*(kg|kgs|kilos?|lb|lbs|pounds)\b/i) ?? take(/\b(bodyweight|body\s*weight|bw)\b/i);
  const load = loadM ? (loadM[2] ? `${loadM[1]} ${/^l|^p/i.test(loadM[2]) ? 'lb' : 'kg'}` : 'Bodyweight') : null;
  const kcalM = take(/~?\s*(\d{2,4})\s*(?:kcal|k?cals?|calories)\b/i);
  const protM = take(/(\d{1,3})\s*g\s*(?:of\s+)?protein\b/i) ?? take(/\bprotein\s*:?\s*(\d{1,3})\s*g\b/i);
  const DUR = /\b(\d{1,3}(?:\.\d+)?)\s*(minutes|mins?|min|seconds|secs?|hours?|hrs?|km|kilomet(?:er|re)s?|miles?|mi)\b/gi;
  // "Run 1 min / walk 2 min" is an interval description: keep it whole rather than pull one number out.
  const durM = (t.match(DUR) ?? []).length === 1 ? take(new RegExp(DUR.source, 'i')) : null;
  const duration = durM ? `${durM[1]} ${normUnit(durM[2]!)}` : null;
  const text = clean(t.replace(/\(\s*[,;]?\s*\)/g, '').replace(/\s*[,;:–—-]\s*$/g, '').replace(/^\s*[,;:–—-]\s*/g, ''));
  return { text, sets, reps, load, duration, restSec, kcal: kcalM ? Number(kcalM[1]) : null, protein: protM ? Number(protM[1]) : null };
}

function normUnit(u: string) {
  const x = u.toLowerCase();
  if (x.startsWith('min')) return 'min';
  if (x.startsWith('sec')) return 'sec';
  if (x.startsWith('h')) return 'h';
  if (x.startsWith('k')) return 'km';
  return 'mi';
}

/** "oats, banana and peanut butter" → ["oats", "banana", "peanut butter"]. */
export function splitFoods(s: string): string[] {
  return s
    .split(/,|;|\+|\s\/\s|\band\b|\bwith\b|\bplus\b|&/i)
    .map((f) => clean(f.replace(/[.()]/g, ' ')).replace(/^(?:a|an|some|the)\s+/i, ''))
    .filter((f) => f.length > 1 && f.length <= 80 && !/^\d+$/.test(f))
    .slice(0, 40);
}

// ---------------------------------------------------------------- headers

interface Header {
  label: string;
  weekday: number | null;
  cycle: boolean;
  daily: boolean;
  rest: boolean;
  /** Text on the same line after the header, e.g. "Monday: 5 km run". */
  inline: string;
}

function headerOf(raw: string, isHeading: boolean): Header | null {
  const s = clean(raw.replace(/^#{1,6}\s*/, '').replace(/^\*\*(.+?)\*\*:?/, '$1:'));
  if (!s || s.length > 120) return null;
  // A sentence ("Each day follows the last. Day 4 is rest.") is a note, not a day heading.
  if (!isHeading && /[.!?]$/.test(s) && s.split(/\s+/).length > 5) return null;
  const wd = WEEKDAY_RE.exec(s);
  const cyc = CYCLE_RE.exec(s);
  const dm = DAILY_RE.exec(s);
  const daily = dm && /^\s*(?:[:–—(-]|$)/.test(s.slice(dm[0].length)) ? dm : null;
  const m = wd ?? cyc ?? daily;
  if (m) {
    const after = s.slice(m[0].length);
    // "Monday – Push", "Day 1: Upper body", "Day A (legs)": the label is the short part; anything after a colon is inline content.
    const colon = /^\s*(?:[–—-]\s*([^:]{0,50}))?\s*(?:\(([^)]{0,40})\))?\s*:\s*(.*)$/.exec(after);
    const dash = /^\s*[–—-]\s*(.*)$/.exec(after);
    let sub = '';
    let inline = '';
    if (colon) {
      sub = clean(colon[1] ?? colon[2] ?? '');
      inline = clean(colon[3] ?? '');
    } else if (dash) sub = clean(dash[1] ?? '');
    else if (/^\s*\(([^)]*)\)\s*$/.test(after)) sub = clean(after.replace(/[()]/g, ''));
    else if (after.trim() && !isHeading) {
      // "Monday 5km run" is an item line that starts with a weekday only if it's not a heading.
      inline = clean(after);
    } else sub = clean(after);
    const rest = REST_RE.test(sub) || (REST_RE.test(inline) && inline.length < 30 && !/\d/.test(inline));
    if (rest && !sub && inline) sub = cap(inline);
    const base: string = wd ? (WEEKDAYS[WEEKDAY_INDEX[wd[1]!.slice(0, 3).toLowerCase()]!] ?? '') : cyc ? `${cap(cyc[1]!.toLowerCase())} ${cyc[2]!.toUpperCase()}` : 'Every day';
    const label = wd ? sub : clip(sub ? `${base}: ${sub}` : base, 60);
    return {
      label: clip(label.replace(/^[:–—-]\s*/, ''), 60),
      weekday: wd ? WEEKDAY_INDEX[wd[1]!.slice(0, 3).toLowerCase()]! : null,
      cycle: !!cyc,
      daily: !!daily && !wd && !cyc,
      rest,
      inline: rest && !/\d/.test(inline) ? '' : inline,
    };
  }
  return null;
}

// ---------------------------------------------------------------- tables (Markdown and CSV)

function splitCsv(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const COLS: [keyof Row, RegExp][] = [
  ['day', /^(day|weekday|date|session|workout|week ?day)$/i],
  ['time', /^(time|when|at)$/i],
  ['meal', /^(meal|meal type|course)$/i],
  ['item', /^(exercise|exercises|movement|activity|item|food|foods|dish|what|name|menu|description|meal plan)$/i],
  ['sets', /^(sets?)$/i],
  ['reps', /^(reps?|repetitions|reps per set)$/i],
  ['load', /^(weight|load|kg|lbs?|intensity)$/i],
  ['duration', /^(duration|time ?\(min\)|minutes|distance|length)$/i],
  ['rest', /^(rest|rest ?\(s\)|rest time)$/i],
  ['kcal', /^(kcal|calories|cals?|energy)$/i],
  ['protein', /^(protein|protein ?\(g\))$/i],
  ['notes', /^(notes?|details?|cues?|comments?|instructions?|tips?)$/i],
];
interface Row {
  day?: string;
  time?: string;
  meal?: string;
  item?: string;
  sets?: string;
  reps?: string;
  load?: string;
  duration?: string;
  rest?: string;
  kcal?: string;
  protein?: string;
  notes?: string;
}

function mapHeader(cells: string[]): (keyof Row | null)[] | null {
  const map = cells.map((c) => COLS.find(([, re]) => re.test(clean(c).replace(/[*_]/g, '')))?.[0] ?? null);
  return map.filter(Boolean).length >= 2 && (map.includes('item') || map.includes('meal')) ? map : null;
}

/** Tables become "header + item lines" text, which the line parser then reads. */
function tableToLines(rows: string[][], map: (keyof Row | null)[]): string[] {
  const out: string[] = [];
  let lastDay = '';
  for (const cells of rows) {
    const r: Row = {};
    map.forEach((k, i) => {
      if (k && cells[i] !== undefined) r[k] = clean(cells[i]!);
    });
    if (r.day && r.day !== '' && r.day !== lastDay && !/^[-–—"']*$/.test(r.day)) {
      lastDay = r.day;
      out.push(`## ${r.day}`);
    }
    const name = r.item || r.meal || '';
    if (!name || /^[-–—]+$/.test(name)) {
      if (r.day && REST_RE.test(`${r.notes ?? ''} ${r.item ?? ''}`)) out.push('Rest');
      continue;
    }
    const parts = [r.time, r.meal && r.item ? `${r.meal}: ${r.item}` : name];
    if (r.sets && r.reps) parts.push(`${r.sets}x${r.reps}`);
    else if (r.sets) parts.push(`${r.sets} sets`);
    else if (r.reps) parts.push(`${r.reps} reps`);
    if (r.load && r.load !== '-') parts.push(/[a-z]/i.test(r.load) ? r.load : `${r.load} kg`);
    if (r.duration && r.duration !== '-') parts.push(/[a-z]/i.test(r.duration) ? r.duration : `${r.duration} min`);
    if (r.rest && r.rest !== '-') parts.push(`rest ${/[a-z]/i.test(r.rest) ? r.rest : `${r.rest}s`}`);
    if (r.kcal && r.kcal !== '-') parts.push(`${r.kcal.replace(/\D/g, '')} kcal`);
    if (r.protein && r.protein !== '-') parts.push(`${r.protein.replace(/[^\d.]/g, '')}g protein`);
    out.push(`- ${parts.filter(Boolean).join(' ')}${r.notes && r.notes !== '-' ? ` (${r.notes})` : ''}`);
  }
  return out;
}

/** Replaces Markdown tables and CSV/TSV text with list lines. */
function untable(text: string, warnings: string[]): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  // Whole-file CSV / TSV
  const first = lines.find((l) => l.trim());
  if (first && !first.trim().startsWith('|')) {
    for (const sep of [',', '\t', ';']) {
      if (!first.includes(sep)) continue;
      const map = mapHeader(splitCsv(first, sep));
      if (map) {
        const rows = lines.slice(lines.indexOf(first) + 1).filter((l) => l.trim()).map((l) => splitCsv(l, sep));
        warnings.push(`Read ${rows.length} rows from a spreadsheet.`);
        return tableToLines(rows, map);
      }
    }
  }
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (l.startsWith('|') && (lines[i + 1] ?? '').trim().match(/^\|?\s*:?-{2,}/)) {
      const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const map = mapHeader(cells(l));
      const rows: string[][] = [];
      let j = i + 2;
      for (; j < lines.length && lines[j]!.trim().startsWith('|'); j++) rows.push(cells(lines[j]!));
      if (map) {
        out.push(...tableToLines(rows, map));
      } else {
        // Unknown table: keep each row as a line of text.
        for (const r of rows) out.push(`- ${r.filter(Boolean).join(' · ')}`);
      }
      i = j - 1;
      continue;
    }
    out.push(lines[i]!);
  }
  return out;
}

// ---------------------------------------------------------------- items

function itemFrom(raw: string, kind: PlanKind | null): PlanItem {
  let s = clean(raw.replace(BULLET_RE, ''));
  let time: LocalTime | null = null;
  const t = parseTime(s);
  if (t) {
    time = t.time;
    s = t.rest.replace(/^[–—:-]\s*/, '');
  }
  // Trailing "(notes)" becomes the detail.
  let detail = '';
  const paren = /\(([^()]{3,})\)\s*$/.exec(s);
  if (paren && !/\d/.test(paren[1]!)) {
    detail = clean(paren[1]!);
    s = s.slice(0, paren.index).trim();
  }
  const meal = MEAL_RE.exec(s);
  const item = blankItem(uid('i'));
  item.time = time;
  if (meal) {
    const after = s.slice(meal[0].length).replace(/^\s*(?:\([^)]*\))?\s*[:–—-]?\s*/, '');
    const x = extract(after);
    item.title = cap(clean(meal[0]));
    item.foods = splitFoods(x.text);
    item.kcal = x.kcal;
    item.protein = x.protein;
    if (!item.foods.length && x.text) item.detail = x.text;
    if (detail) item.detail = item.detail ? `${item.detail}. ${detail}` : detail;
    return item;
  }
  const x = extract(s);
  // "Bench press – focus on form" / "Bench press: pause at the bottom"
  const split = /^(.{2,60}?)\s*(?:\s[–—-]\s|:\s)(.+)$/.exec(x.text);
  let title = x.text;
  if (split && (kind === 'workout' || split[1]!.split(' ').length <= 6)) {
    title = split[1]!;
    detail = detail ? `${clean(split[2]!)}. ${detail}` : clean(split[2]!);
  }
  item.title = clip(cap(title.replace(/[,;:–—-]+$/, '').trim()) || 'Item', 160);
  item.detail = clip(detail, 1000);
  item.sets = x.sets;
  item.reps = x.reps;
  item.load = x.load;
  item.duration = x.duration;
  item.restSec = x.restSec;
  item.kcal = x.kcal;
  item.protein = x.protein;
  if (kind === 'diet' && !item.sets && !item.reps) {
    // "Batch cook: chicken, rice, vegetables" → the foods are after the colon.
    const fromDetail = split && splitFoods(split[2]!).length > 1 ? splitFoods(split[2]!) : [];
    item.foods = fromDetail.length ? fromDetail : splitFoods(title).length > 1 ? splitFoods(title) : [];
    if (fromDetail.length && item.detail.startsWith(clean(split![2]!))) item.detail = item.detail.slice(clean(split![2]!).length).replace(/^\.\s*/, '');
  }
  return item;
}

// ---------------------------------------------------------------- main

export function detectKind(text: string): PlanKind {
  const w = (text.match(WORKOUT_WORDS) ?? []).length;
  const d = (text.match(DIET_WORDS) ?? []).length;
  return d > w ? 'diet' : 'workout';
}

/** Read Daybook's own JSON export, or a loose `{ name, days: [{ label, items: [...] }] }`. */
function fromJson(text: string, warnings: string[]): ParsedPlan | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const o = (j && typeof j === 'object' ? ((j as { plan?: unknown }).plan ?? j) : null) as Record<string, unknown> | null;
  if (!o || !Array.isArray(o.days)) {
    warnings.push('That JSON doesn’t look like a plan, so it was read as text.');
    return null;
  }
  const kind: PlanKind = o.kind === 'diet' ? 'diet' : o.kind === 'workout' ? 'workout' : detectKind(text);
  const days: PlanDay[] = [];
  for (const d of o.days as unknown[]) {
    if (!d || typeof d !== 'object') continue;
    const dd = d as Record<string, unknown>;
    const label = typeof dd.label === 'string' ? dd.label : typeof dd.name === 'string' ? dd.name : typeof dd.day === 'string' ? dd.day : '';
    const h = headerOf(label, true);
    const items: PlanItem[] = [];
    for (const it of Array.isArray(dd.items) ? dd.items : Array.isArray(dd.exercises) ? dd.exercises : Array.isArray(dd.meals) ? dd.meals : []) {
      if (typeof it === 'string') {
        items.push(itemFrom(it, kind));
        continue;
      }
      if (!it || typeof it !== 'object') continue;
      const r = it as Record<string, unknown>;
      const str = (k: string) => (typeof r[k] === 'string' ? (r[k] as string) : typeof r[k] === 'number' ? String(r[k]) : null);
      const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : str(k) && !isNaN(Number(str(k))) ? Number(str(k)) : null);
      const base = blankItem(uid('i'), clip(cap(clean(str('title') ?? str('name') ?? str('exercise') ?? str('meal') ?? 'Item')), 160));
      const t = str('time') ? parseTime(` ${str('time')} `) : null;
      items.push({
        ...base,
        time: t?.time ?? (/^\d{2}:\d{2}$/.test(str('time') ?? '') ? (str('time') as LocalTime) : null),
        detail: clip(str('detail') ?? str('notes') ?? str('description') ?? '', 1000),
        sets: n('sets') !== null ? Math.min(50, Math.max(1, Math.round(n('sets')!))) : null,
        reps: str('reps')?.slice(0, 20) ?? null,
        load: str('load')?.slice(0, 30) ?? (n('weight') !== null ? `${n('weight')} kg` : null),
        duration: str('duration')?.slice(0, 30) ?? null,
        restSec: n('restSec') ?? n('rest'),
        foods: Array.isArray(r.foods) ? (r.foods as unknown[]).filter((f): f is string => typeof f === 'string').map((f) => f.slice(0, 80)).slice(0, 40) : str('foods') ? splitFoods(str('foods')!) : [],
        kcal: n('kcal') ?? n('calories'),
        protein: n('protein'),
      });
    }
    days.push({
      id: uid('d'),
      label: clip(typeof dd.label === 'string' && typeof dd.weekday === 'number' ? dd.label : (h?.label ?? label), 60),
      weekday: typeof dd.weekday === 'number' && dd.weekday >= 0 && dd.weekday <= 6 ? dd.weekday : (h?.weekday ?? null),
      rest: dd.rest === true || (h?.rest ?? false) || (items.length === 0 && REST_RE.test(label)),
      items: items.slice(0, 60),
    });
  }
  if (!days.length) return null;
  const sched = o.schedule === 'weekly' || o.schedule === 'cycle' || o.schedule === 'daily' ? o.schedule : days.every((d) => d.weekday !== null) ? 'weekly' : days.length === 1 ? 'daily' : 'cycle';
  return {
    name: clip(typeof o.name === 'string' && o.name.trim() ? o.name.trim() : kind === 'diet' ? 'Imported meal plan' : 'Imported workout', 80),
    kind,
    schedule: sched,
    days: days.slice(0, 60),
    notes: typeof o.notes === 'string' ? o.notes.slice(0, 4000) : '',
    waterGoal: typeof o.waterGoal === 'number' ? Math.min(30, Math.max(0, Math.round(o.waterGoal))) : null,
    warnings,
  };
}

export function parsePlan(input: string, forceKind?: PlanKind): ParsedPlan {
  const warnings: string[] = [];
  const text = input.slice(0, MAX_IMPORT_BYTES).replace(/^\uFEFF/, '');
  if (input.length > MAX_IMPORT_BYTES) warnings.push('The text was very long, so only the first part was read.');
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const j = fromJson(trimmed.startsWith('[') ? `{"days":${trimmed}}` : trimmed, warnings);
    if (j) return forceKind ? { ...j, kind: forceKind } : j;
  }
  const kind = forceKind ?? detectKind(text);
  const lines = untable(text, warnings);

  let name = '';
  const notes: string[] = [];
  const days: PlanDay[] = [];
  let cur: PlanDay | null = null;
  let meal: PlanItem | null = null; // a meal header like "Breakfast:" collecting the bullets below it
  let sawWeekday = false;
  let sawCycle = false;
  let waterGoal: number | null = null;

  const ensureDay = () => {
    if (!cur) {
      cur = { id: uid('d'), label: '', weekday: null, rest: false, items: [] };
      days.push(cur);
    }
    return cur;
  };

  const nextPlain = (i: number) => {
    for (let j = i + 1; j < lines.length; j++) if (lines[j]!.trim()) return lines[j]!;
    return null;
  };
  for (let li = 0; li < lines.length; li++) {
    const rawLine = lines[li]!;
    const line = rawLine.replace(/\t/g, ' ');
    const plain = line.trim();
    if (!plain) {
      meal = null;
      continue;
    }
    if (/^[-=_*]{3,}$/.test(plain)) continue; // horizontal rules
    const heading = /^#{1,6}\s/.test(plain) || /^\*\*[^*]+\*\*:?$/.test(plain);
    const bulleted = BULLET_RE.test(line);

    // Water target anywhere: "Water: 8 glasses", "Drink 2 L of water"
    const water = /\b(\d{1,2})\s*(?:glasses|cups)\s+(?:of\s+)?water\b|\bwater\b[^\d]{0,12}(\d{1,2})\s*(?:glasses|cups)\b/i.exec(plain);
    if (water && kind === 'diet') {
      waterGoal = Number(water[1] ?? water[2]);
      if (!bulleted || plain.length < 40) continue;
    }

    const h = bulleted && !/^\s*[-*]\s+\*\*/.test(line) ? null : headerOf(plain, heading);
    if (h) {
      if (h.weekday !== null) sawWeekday = true;
      if (h.cycle) sawCycle = true;
      // Same weekday twice (e.g. a table with one row per exercise) continues that day.
      const again: PlanDay | null = h.weekday !== null ? (days.find((d) => d.weekday === h.weekday) ?? null) : h.cycle ? (days.find((d) => d.label === h.label) ?? null) : null;
      cur = again ?? { id: uid('d'), label: h.label, weekday: h.weekday, rest: h.rest, items: [] };
      if (!again) days.push(cur);
      meal = null;
      // "Day 1: Push" followed by exercises: "Push" is the day's name, not an item.
      const following = nextPlain(li);
      const labelLike = h.inline.length <= 40 && !/\d/.test(h.inline) && !MEAL_RE.test(h.inline) && h.inline.split(/\s+/).length <= 5;
      if (h.inline && labelLike && following && BULLET_RE.test(following) && !again) {
        cur.label = clip(h.weekday !== null ? h.inline : `${cur.label}: ${h.inline}`, 60);
      } else if (h.inline) {
        // "Monday: Run 5 km, Core 10 min" → one item per comma-separated part when they look like exercises.
        const parts = kind === 'workout' && h.inline.includes(',') && !/\d\s*,\s*\d/.test(h.inline) ? h.inline.split(',') : [h.inline];
        for (const p of parts) if (p.trim()) cur.items.push(itemFrom(p, kind));
      }
      continue;
    }

    // A title line before any day: the plan's name, then notes.
    if (!days.length && !bulleted && !MEAL_RE.test(plain) && !parseTime(plain) && (heading || !name || /[.!?]$/.test(plain))) {
      const t = clean(plain.replace(/^#{1,6}\s*/, '').replace(/:$/, ''));
      const nxt = nextPlain(li);
      // A first line is the plan's name only if it reads like a title: a heading, no numbers, or followed by a blank line.
      const looksLikeTitle = heading || !/\d/.test(t) || /^\s*$/.test(lines[li + 1] ?? '');
      const sameAsNext = nxt !== null && !heading && !BULLET_RE.test(nxt) && headerOf(nxt.trim(), false) === null && /\d/.test(t);
      if (!name && looksLikeTitle && !sameAsNext && t.length <= 80 && !/[.!?]$/.test(t)) {
        name = t;
        continue;
      }
      // Sentences are notes ("A simple 3-day plan."); short lines like "Walk 30 min" are items.
      const sentence = /[.!?]$/.test(t) && t.split(/\s+/).length > 6;
      if (sentence || (!/\d\s*[x×]\s*\d|\bsets?\b|\breps?\b/i.test(t) && (heading || /[.!?]$/.test(t) || t.split(/\s+/).length > 8))) {
        notes.push(t);
        continue;
      }
    }

    // Standalone "Rest" / "Rest day" inside a day.
    if (cur && REST_RE.test(plain) && plain.replace(BULLET_RE, '').trim().length < 25 && !/\d/.test(plain)) {
      (cur as PlanDay).rest = (cur as PlanDay).items.length === 0;
      continue;
    }

    // Meal header followed by bullets: "Breakfast:" / "**Lunch**"
    const mealHead = !bulleted && MEAL_RE.exec(clean(plain.replace(/^#{1,6}\s*/, '')));
    if (mealHead && /^\s*(?:#{1,6}\s*)?(?:\*\*)?[^:]{0,40}(?:\*\*)?:?\s*(?:\([^)]*\))?\s*$/.test(plain)) {
      const it = itemFrom(clean(plain.replace(/^#{1,6}\s*/, '').replace(/:$/, '')), 'diet');
      ensureDay().items.push(it);
      meal = it;
      continue;
    }
    if (meal && bulleted) {
      const x = extract(clean(line.replace(BULLET_RE, '')));
      if (x.kcal !== null) meal.kcal = (meal.kcal ?? 0) + x.kcal;
      if (x.protein !== null) meal.protein = (meal.protein ?? 0) + x.protein;
      if (x.text && meal.foods.length < 40) meal.foods.push(clip(x.text, 80));
      continue;
    }

    ensureDay().items.push(itemFrom(line, kind));
  }

  for (const d of days) {
    d.items = d.items.filter((i) => i.title.trim()).slice(0, 60);
    if (d.items.length && d.rest && !d.label) d.rest = false;
  }
  let kept = days.filter((d) => d.items.length || d.rest || d.label);
  if (!kept.length) kept = [{ id: uid('d'), label: '', weekday: null, rest: false, items: [] }];

  let schedule: PlanSchedule;
  if (sawWeekday && kept.every((d) => d.weekday !== null)) schedule = 'weekly';
  else if (sawWeekday && !sawCycle) {
    schedule = 'weekly';
    const stray = kept.filter((d) => d.weekday === null);
    // Content before the first weekday heading applies to every day: merge it as notes.
    for (const d of stray) notes.push(...d.items.map((i) => i.title));
    kept = kept.filter((d) => d.weekday !== null);
    if (stray.length) warnings.push('Lines before the first day were kept as notes.');
  } else if (kept.length === 1) {
    schedule = 'daily';
    kept[0]!.label ||= 'Every day';
  } else schedule = 'cycle';

  if (schedule === 'cycle') kept.forEach((d, i) => (d.label ||= `Day ${i + 1}`));

  const itemCount = kept.reduce((n, d) => n + d.items.length, 0);
  if (!itemCount) warnings.push('No items were found. Try one item per line, under day headings like “Monday” or “Day 1”.');
  if (schedule === 'weekly') {
    const missing = [1, 2, 3, 4, 5, 6, 0].filter((w) => !kept.some((d) => d.weekday === w)).length;
    if (missing) warnings.push(`${missing} weekday${missing === 1 ? ' has' : 's have'} nothing planned, so ${missing === 1 ? 'it’s a' : 'they’re'} rest day${missing === 1 ? '' : 's'}.`);
  }
  const timed = kept.flatMap((d) => d.items).filter((i) => i.time).length;
  if (itemCount && !timed) warnings.push(kind === 'diet' ? 'No times were found. Add meal times to get a reminder for each meal.' : 'No times were found. Add a time to get a workout reminder.');

  return {
    name: clip(name || (kind === 'diet' ? 'My meal plan' : 'My workout plan'), 80),
    kind,
    schedule,
    days: kept.slice(0, 60),
    notes: notes.join('\n').slice(0, 4000),
    waterGoal,
    warnings,
  };
}

/** Typical meal times, for "Add usual meal times" on an imported diet with none. */
export function suggestMealTime(title: string): LocalTime | null {
  const t = title.toLowerCase();
  if (/breakfast/.test(t)) return '07:30';
  if (/brunch/.test(t)) return '10:30';
  if (/morning snack/.test(t)) return '10:00';
  if (/lunch/.test(t)) return '12:30';
  if (/afternoon snack|^snack/.test(t)) return '15:30';
  if (/pre[- ]?workout/.test(t)) return '16:30';
  if (/post[- ]?workout/.test(t)) return '18:30';
  if (/dinner|supper|^tea$/.test(t)) return '18:30';
  if (/evening snack|bedtime|late snack|dessert/.test(t)) return '20:00';
  const m = /meal\s*(\d)/.exec(t);
  if (m) return (['07:30', '10:30', '13:00', '16:00', '19:00', '21:00'] as LocalTime[])[Number(m[1]) - 1] ?? null;
  return null;
}

/** Makes a storable plan from a parse result. */
export function toPlan(p: ParsedPlan, id: string, startDate: IsoDate, now: number): Plan {
  const plan: Plan = {
    id,
    kind: p.kind,
    name: p.name,
    schedule: p.schedule,
    startDate,
    active: true,
    days: p.days.map((d) => ({ ...d, items: d.items.map((i) => ({ ...i })) })),
    notes: p.notes,
    notify: { ...DEFAULT_NOTIFY, summaryAt: p.days.some((d) => d.items.some((i) => i.time)) ? null : p.kind === 'workout' ? '08:00' : null },
    waterGoal: p.kind === 'diet' ? p.waterGoal : null,
    shopping: { week: null, done: [] },
    createdAt: now,
    updatedAt: now,
  };
  return planSchema.parse(plan);
}

/** For ChatGPT or any chatbot: asks for a plan in the format this importer reads best. */
export function chatPrompt(kind: PlanKind): string {
  return kind === 'workout'
    ? `Write me a weekly workout plan. Format it exactly like this so I can import it into an app:

# Plan name
## Monday – Upper body
- 18:00 Bench press 4x8 @ 60 kg (rest 90s)
- Seated row 3x10 @ 45 kg
- Plank 3x30 sec
## Tuesday – Rest
## Wednesday – Lower body
- 18:00 Squat 4x6 @ 80 kg
...

Rules: one exercise per line starting with "- "; sets x reps; weight with kg or lb if relevant; a start time on the first exercise of each day; mark rest days. My goal, experience and equipment: [describe them here]`
    : `Write me a weekly meal plan. Format it exactly like this so I can import it into an app:

# Plan name
Water: 8 glasses
## Monday
- 07:30 Breakfast: oats, banana, peanut butter (450 kcal, 20g protein)
- 12:30 Lunch: chicken wrap, salad
- 15:30 Snack: yoghurt, berries
- 18:30 Dinner: salmon, rice, broccoli
## Tuesday
...

Rules: one meal per line starting with "- "; a time first; the meal name then a colon and the foods separated by commas; calories and protein in brackets if you know them. My goals, food preferences and allergies: [describe them here]. Keep it a general, balanced plan, not medical advice.`;
}
