import { z } from 'zod';
import { addDays, diffDays, inWindow, todayIn, weekdayOf, weekStart, zonedToEpoch } from './dates';
import { isoDate, localTime, timestamp, type IsoDate, type LocalTime } from './types';

/**
 * Diet and workout plans: imported from text, a file, a spreadsheet or a template, then ticked off
 * day by day. Everything here is pure (no storage), so it is easy to test.
 */

// ---------------------------------------------------------------- schema

export const planKind = z.enum(['workout', 'diet']);
export type PlanKind = z.infer<typeof planKind>;

/** weekly: days are tied to weekdays. cycle: Day 1, Day 2… repeat from the start date. daily: one day, every day. */
export const planSchedule = z.enum(['weekly', 'cycle', 'daily']);
export type PlanSchedule = z.infer<typeof planSchedule>;

export const planItemSchema = z.object({
  id: z.string().min(1).max(40),
  title: z.string().min(1).max(160),
  time: localTime.nullable(),
  detail: z.string().max(1000),
  // Workouts
  sets: z.number().int().min(1).max(50).nullable(),
  reps: z.string().max(20).nullable(),
  load: z.string().max(30).nullable(),
  duration: z.string().max(30).nullable(),
  restSec: z.number().int().min(0).max(1800).nullable(),
  // Meals
  foods: z.array(z.string().min(1).max(80)).max(40),
  kcal: z.number().min(0).max(10000).nullable(),
  protein: z.number().min(0).max(1000).nullable(),
});
export type PlanItem = z.infer<typeof planItemSchema>;

export const planDaySchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().max(60),
  /** 0 = Sunday … 6 = Saturday. Only used by weekly plans. */
  weekday: z.number().int().min(0).max(6).nullable(),
  rest: z.boolean(),
  items: z.array(planItemSchema).max(60),
});
export type PlanDay = z.infer<typeof planDaySchema>;

export const planNotifySchema = z.object({
  /** A notification for each item that has a time. */
  items: z.boolean(),
  /** Minutes before the item's time. */
  leadMin: z.number().int().min(0).max(120),
  /** One "here's today" summary at this time, or none. */
  summaryAt: localTime.nullable(),
  /** Off by default: names of meals and exercises stay off the lock screen. */
  showNames: z.boolean(),
  delivery: z.enum(['system', 'in-app']),
});
export type PlanNotify = z.infer<typeof planNotifySchema>;

export const planSchema = z.object({
  id: z.string().min(1).max(60),
  kind: planKind,
  name: z.string().min(1).max(80),
  schedule: planSchedule,
  startDate: isoDate,
  active: z.boolean(),
  days: z.array(planDaySchema).min(1).max(60),
  notes: z.string().max(4000),
  notify: planNotifySchema,
  /** Glasses of water a day, for diet plans. */
  waterGoal: z.number().int().min(0).max(30).nullable(),
  /** Shopping list ticks, reset each week. */
  shopping: z.object({ week: isoDate.nullable(), done: z.array(z.string().max(80)).max(400) }),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Plan = z.infer<typeof planSchema>;

export const skipReason = z.enum(['rest', 'ill', 'injured', 'busy', 'other']);
export type SkipReason = z.infer<typeof skipReason>;
export const SKIP_LABEL: Record<SkipReason, string> = { rest: 'Rest', ill: 'Unwell', injured: 'Injured or sore', busy: 'No time', other: 'Other' };

export const loggedSetSchema = z.object({ reps: z.number().min(0).max(1000).nullable(), load: z.number().min(0).max(2000).nullable() });
export type LoggedSet = z.infer<typeof loggedSetSchema>;

/** One item on one date. Water is stored with itemId `WATER`. */
export const planLogSchema = z.object({
  id: z.string(), // `${planId}|${date}|${itemId}`
  planId: z.string(),
  date: isoDate,
  itemId: z.string(),
  status: z.enum(['done', 'skipped']),
  reason: skipReason.nullable(),
  sets: z.array(loggedSetSchema).max(50),
  note: z.string().max(500),
  value: z.number().min(0).max(1000).nullable(),
  at: timestamp,
});
export type PlanLog = z.infer<typeof planLogSchema>;

export const bodyLogSchema = z.object({
  id: z.string(), // the date
  date: isoDate,
  weight: z.number().min(20).max(500),
  unit: z.enum(['kg', 'lb']),
  at: timestamp,
});
export type BodyLog = z.infer<typeof bodyLogSchema>;

export const WATER = 'WATER';
export const logId = (planId: string, date: IsoDate, itemId: string) => `${planId}|${date}|${itemId}`;

export const DEFAULT_NOTIFY: PlanNotify = { items: true, leadMin: 0, summaryAt: null, showNames: false, delivery: 'system' };

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
/** Monday-first order for display. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function blankItem(id: string, title = ''): PlanItem {
  return { id, title, time: null, detail: '', sets: null, reps: null, load: null, duration: null, restSec: null, foods: [], kcal: null, protein: null };
}

// ---------------------------------------------------------------- schedule

/** The plan day that applies on `date`, or null when the plan has nothing that day. */
export function dayFor(plan: Pick<Plan, 'schedule' | 'days' | 'startDate' | 'active'>, date: IsoDate): PlanDay | null {
  if (!plan.active || date < plan.startDate || !plan.days.length) return null;
  if (plan.schedule === 'daily') return plan.days[0] ?? null;
  if (plan.schedule === 'weekly') return plan.days.find((d) => d.weekday === weekdayOf(date)) ?? null;
  const i = diffDays(plan.startDate, date) % plan.days.length;
  return plan.days[i] ?? null;
}

/** Items that count on a date (none on rest days). */
export function plannedItems(plan: Plan, date: IsoDate): PlanItem[] {
  const d = dayFor(plan, date);
  return d && !d.rest ? d.items : [];
}

export function scheduleLabel(plan: Pick<Plan, 'schedule' | 'days'>): string {
  if (plan.schedule === 'daily') return 'Every day';
  if (plan.schedule === 'cycle') {
    const rest = plan.days.filter((d) => d.rest).length;
    return `${plan.days.length}-day cycle${rest ? `, ${rest} rest` : ''}`;
  }
  const active = plan.days.filter((d) => !d.rest && d.weekday !== null).length;
  return `${active} day${active === 1 ? '' : 's'} a week`;
}

export function dayTitle(plan: Pick<Plan, 'schedule'>, day: PlanDay): string {
  if (plan.schedule === 'weekly' && day.weekday !== null) {
    const wd: string = WEEKDAYS[day.weekday] ?? '';
    return day.label && day.label.toLowerCase() !== wd.toLowerCase() ? `${wd} · ${day.label}` : wd;
  }
  return day.label || 'Every day';
}

// ---------------------------------------------------------------- progress

export interface DayResult {
  date: IsoDate;
  planned: number;
  done: number;
  skipped: number;
  rest: boolean;
}

export function dayResult(plan: Plan, logs: ReadonlyMap<string, PlanLog>, date: IsoDate): DayResult {
  const d = dayFor(plan, date);
  const items = d && !d.rest ? d.items : [];
  let done = 0;
  let skipped = 0;
  for (const it of items) {
    const l = logs.get(logId(plan.id, date, it.id));
    if (l?.status === 'done') done++;
    else if (l?.status === 'skipped') skipped++;
  }
  return { date, planned: items.length, done, skipped, rest: !d || d.rest || items.length === 0 };
}

/** A day is complete when every item was done or skipped for a reason (rest and illness never count against you). */
export const complete = (r: DayResult) => r.planned > 0 && r.done + r.skipped >= r.planned;

export interface PlanStats {
  /** Done ÷ planned over the last 7 and 30 days up to yesterday-or-today. Skips with a reason are left out of both. */
  week: number | null;
  month: number | null;
  streak: number;
  best: number;
  sessions: number;
  doneItems: number;
}

/**
 * Streak: consecutive planned days that were completed, ending today (if complete) or yesterday.
 * Days with nothing planned don't break it.
 */
export function planStats(plan: Plan, logs: ReadonlyMap<string, PlanLog>, today: IsoDate): PlanStats {
  const from = plan.startDate;
  const rate = (days: number) => {
    let planned = 0;
    let done = 0;
    for (let i = 0; i < days; i++) {
      const date = addDays(today, -i);
      if (date < from) break;
      const r = dayResult(plan, logs, date);
      if (i === 0 && !complete(r)) continue; // today isn't over yet
      planned += r.planned - r.skipped;
      done += r.done;
    }
    return planned > 0 ? done / planned : null;
  };
  let streak = 0;
  let best = 0;
  let run = 0;
  let sessions = 0;
  let doneItems = 0;
  const span = Math.min(730, Math.max(0, diffDays(from, today)));
  let currentOpen = true;
  for (let i = 0; i <= span; i++) {
    const date = addDays(today, -i);
    const r = dayResult(plan, logs, date);
    doneItems += r.done;
    if (r.done > 0) sessions++;
    if (r.rest) continue;
    if (complete(r)) {
      run++;
      if (currentOpen) streak = run;
    } else if (i === 0) {
      continue; // today can still be finished
    } else {
      currentOpen = false;
      run = 0;
    }
    best = Math.max(best, run);
  }
  return { week: rate(7), month: rate(30), streak, best: Math.max(best, streak), sessions, doneItems };
}

/** Day-by-day results for a heatmap, oldest first. */
export function history(plan: Plan, logs: ReadonlyMap<string, PlanLog>, today: IsoDate, days: number): DayResult[] {
  const out: DayResult[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(dayResult(plan, logs, addDays(today, -i)));
  return out;
}

// ---------------------------------------------------------------- workout records

const num = (s: string | null | undefined) => {
  const m = /(\d+(?:\.\d+)?)/.exec(s ?? '');
  return m ? Number(m[1]) : null;
};
export const exerciseKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Estimated one-rep max (Epley). Only meaningful for 1–12 reps. */
export const e1rm = (load: number, reps: number) => (reps <= 1 ? load : load * (1 + reps / 30));

export interface ExerciseRecord {
  key: string;
  title: string;
  unit: 'kg' | 'lb';
  bestLoad: number | null;
  bestE1rm: number | null;
  bestReps: number | null;
  sessions: number;
  lastDate: IsoDate | null;
}

export function records(plan: Plan, logs: readonly PlanLog[]): ExerciseRecord[] {
  const titles = new Map<string, string>();
  const units = new Map<string, 'kg' | 'lb'>();
  for (const d of plan.days)
    for (const it of d.items) {
      titles.set(it.id, it.title);
      units.set(it.id, /lb/i.test(it.load ?? '') ? 'lb' : 'kg');
    }
  const by = new Map<string, ExerciseRecord>();
  for (const l of logs) {
    if (l.planId !== plan.id || l.status !== 'done' || !l.sets.length) continue;
    const title = titles.get(l.itemId);
    if (!title) continue;
    const key = exerciseKey(title);
    const r = by.get(key) ?? { key, title, unit: units.get(l.itemId) ?? 'kg', bestLoad: null, bestE1rm: null, bestReps: null, sessions: 0, lastDate: null };
    r.sessions++;
    if (!r.lastDate || l.date > r.lastDate) r.lastDate = l.date;
    for (const s of l.sets) {
      if (s.load !== null && s.load > 0) {
        r.bestLoad = Math.max(r.bestLoad ?? 0, s.load);
        if (s.reps !== null && s.reps > 0 && s.reps <= 12) r.bestE1rm = Math.max(r.bestE1rm ?? 0, Math.round(e1rm(s.load, s.reps) * 10) / 10);
      }
      if (s.reps !== null) r.bestReps = Math.max(r.bestReps ?? 0, s.reps);
    }
    by.set(key, r);
  }
  return [...by.values()].sort((a, b) => (b.lastDate ?? '').localeCompare(a.lastDate ?? ''));
}

/** The most recent logged sets for the same exercise before `date`, to show "last time". */
export function lastSets(plan: Plan, logs: readonly PlanLog[], item: PlanItem, date: IsoDate): { date: IsoDate; sets: LoggedSet[] } | null {
  const ids = new Set<string>();
  const key = exerciseKey(item.title);
  for (const d of plan.days) for (const it of d.items) if (exerciseKey(it.title) === key) ids.add(it.id);
  let best: PlanLog | null = null;
  for (const l of logs) {
    if (l.planId !== plan.id || !ids.has(l.itemId) || l.date >= date || !l.sets.length) continue;
    if (!best || l.date > best.date) best = l;
  }
  return best ? { date: best.date, sets: best.sets } : null;
}

/** Starting rows for the set logger: last time's numbers, else the plan's. */
export function suggestedSets(item: PlanItem, last: { sets: LoggedSet[] } | null): LoggedSet[] {
  if (last?.sets.length) return last.sets.map((s) => ({ ...s }));
  const n = Math.min(item.sets ?? 3, 12);
  return Array.from({ length: n }, () => ({ reps: num(item.reps), load: num(item.load) }));
}

export const volume = (sets: readonly LoggedSet[]) => sets.reduce((v, s) => v + (s.reps ?? 0) * (s.load ?? 0), 0);

// ---------------------------------------------------------------- meals

export function dayTotals(items: readonly PlanItem[]): { kcal: number | null; protein: number | null } {
  const k = items.filter((i) => i.kcal !== null);
  const p = items.filter((i) => i.protein !== null);
  return { kcal: k.length ? k.reduce((v, i) => v + (i.kcal ?? 0), 0) : null, protein: p.length ? p.reduce((v, i) => v + (i.protein ?? 0), 0) : null };
}

export interface ShoppingItem {
  key: string;
  name: string;
  count: number;
}

/** Foods needed for the 7 days starting Monday of `date`'s week, with how many meals use each. */
export function shoppingList(plan: Plan, date: IsoDate): ShoppingItem[] {
  const start = weekStart(date);
  const by = new Map<string, ShoppingItem>();
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const d = dayFor({ ...plan, active: true }, day);
    if (!d || d.rest) continue;
    for (const it of d.items)
      for (const f of it.foods) {
        const name = f.replace(/^\s*(?:\d+(?:[.,/]\d+)?\s*(?:g|kg|ml|l|cups?|tbsp|tsp|slices?|pieces?|x|handfuls?|scoops?|serves?|servings?)?\s+(?:of\s+)?)/i, '').trim() || f.trim();
        const key = name.toLowerCase().replace(/\s+/g, ' ').replace(/(?<=[a-z]{3})(es|s)$/, '');
        const cur = by.get(key);
        if (cur) cur.count++;
        else by.set(key, { key, name: name[0]!.toUpperCase() + name.slice(1), count: 1 });
      }
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- notifications

export const PLAN_GRACE_MS = 2 * 60 * 60 * 1000;

export interface DuePlanNotice {
  /** Claimed in the notification log as `${key}|${date}`. */
  key: string;
  date: IsoDate;
  fireAt: number;
  suppressed: boolean;
  delivery: 'system' | 'in-app';
  title: string;
  body: string;
  planId: string;
}

const fmt12 = (t: LocalTime) => {
  const [h, m] = t.split(':').map(Number) as [number, number];
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** Generic wording unless the plan allows names, so diets and workouts don't show on a lock screen. */
export function itemNotice(plan: Plan, item: PlanItem): { title: string; body: string } {
  const what = plan.kind === 'diet' ? 'Meal' : 'Workout';
  if (plan.notify.showNames) {
    const extra = plan.kind === 'workout' ? [item.sets && item.reps ? `${item.sets} × ${item.reps}` : null, item.load, item.duration].filter(Boolean).join(' · ') : item.foods.slice(0, 4).join(', ');
    return { title: item.title, body: `${item.time ? `${fmt12(item.time)} · ` : ''}${extra || plan.name}` };
  }
  return { title: `${what} reminder`, body: `Something on your ${plan.kind === 'diet' ? 'meal' : 'workout'} plan is due${item.time ? ` at ${fmt12(item.time)}` : ''}. Open Daybook to tick it off.` };
}

export function summaryNotice(plan: Plan, day: PlanDay): { title: string; body: string } {
  const n = day.items.length;
  if (plan.notify.showNames) {
    const list = day.items.slice(0, 4).map((i) => i.title).join(', ');
    return { title: `Today: ${day.label || plan.name}`, body: `${n} item${n === 1 ? '' : 's'}: ${list}${n > 4 ? '…' : ''}` };
  }
  return { title: plan.kind === 'diet' ? 'Today’s meals' : 'Today’s workout', body: `${n} item${n === 1 ? '' : 's'} on your plan today. Open Daybook to see them.` };
}

/**
 * Plan notifications due now that haven't been delivered (or ticked off) yet. Each fires once per
 * day; quiet hours suppress them.
 */
export function duePlanNotices(
  plans: readonly Plan[],
  logs: ReadonlyMap<string, PlanLog>,
  settings: { timezone: string; quietHours: { enabled: boolean; start: LocalTime; end: LocalTime } },
  now: number,
  delivered: ReadonlySet<string>,
): DuePlanNotice[] {
  const tz = settings.timezone;
  const today = todayIn(tz, now);
  const quiet = (t: LocalTime) => settings.quietHours.enabled && inWindow(t, settings.quietHours.start, settings.quietHours.end);
  const out: DuePlanNotice[] = [];
  for (const plan of plans) {
    if (!plan.active) continue;
    for (const date of [addDays(today, -1), today]) {
      const day = dayFor(plan, date);
      if (!day || day.rest || !day.items.length) continue;
      const push = (key: string, time: LocalTime, fireAt: number, msg: { title: string; body: string }) => {
        if (delivered.has(`${key}|${date}`)) return;
        if (now >= fireAt && now - fireAt < PLAN_GRACE_MS) out.push({ key, date, fireAt, suppressed: quiet(time), delivery: plan.notify.delivery, planId: plan.id, ...msg });
      };
      if (plan.notify.summaryAt) push(`plan:${plan.id}:summary`, plan.notify.summaryAt, zonedToEpoch(date, plan.notify.summaryAt, tz), summaryNotice(plan, day));
      if (!plan.notify.items) continue;
      for (const it of day.items) {
        if (!it.time) continue;
        if (logs.has(logId(plan.id, date, it.id))) continue;
        const fireAt = zonedToEpoch(date, it.time, tz) - plan.notify.leadMin * 60_000;
        push(`plan:${plan.id}:${it.id}`, it.time, fireAt, itemNotice(plan, it));
      }
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt);
}

/** Next few plan notification times, for the reminders screen. */
export function upcomingPlanNotices(plan: Plan, tz: string, now: number, days = 7): { at: number; label: string }[] {
  const today = todayIn(tz, now);
  const out: { at: number; label: string }[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const day = dayFor(plan, date);
    if (!day || day.rest || !day.items.length) continue;
    if (plan.notify.summaryAt) out.push({ at: zonedToEpoch(date, plan.notify.summaryAt, tz), label: 'Day summary' });
    if (plan.notify.items) for (const it of day.items) if (it.time) out.push({ at: zonedToEpoch(date, it.time, tz) - plan.notify.leadMin * 60_000, label: it.title });
  }
  return out.filter((x) => x.at > now).sort((a, b) => a.at - b.at);
}

// ---------------------------------------------------------------- calendar file

const icsEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsFold = (line: string) => {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let rest = line.slice(75); rest.length; rest = rest.slice(74)) parts.push(' ' + rest.slice(0, 74));
  return parts.join('\r\n');
};
const icsUtc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * A calendar file with an event and alarm for every timed item over the next `days` days, so phones
 * remind you even when Daybook is closed. Names are left out unless the plan allows them.
 */
export function buildPlanIcs(plans: readonly Plan[], tz: string, from: IsoDate, days = 28, now = Date.now()): { ics: string; events: number } {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daybook//Plans//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Daybook plans'];
  let events = 0;
  for (const plan of plans) {
    if (!plan.active) continue;
    for (let i = 0; i < days; i++) {
      const date = addDays(from, i);
      const day = dayFor(plan, date);
      if (!day || day.rest) continue;
      const timed = day.items.filter((it) => it.time);
      const list = plan.notify.items ? timed : [];
      if (plan.notify.summaryAt) list.unshift({ ...day.items[0]!, id: 'summary', time: plan.notify.summaryAt, title: summaryNotice(plan, day).title });
      for (const it of list) {
        const start = zonedToEpoch(date, it.time!, tz) - (it.id === 'summary' ? 0 : plan.notify.leadMin * 60_000);
        const msg = it.id === 'summary' ? summaryNotice(plan, day) : itemNotice(plan, it);
        lines.push(
          'BEGIN:VEVENT',
          `UID:${plan.id}-${it.id}-${date}@daybook.local`,
          `DTSTAMP:${icsUtc(now)}`,
          `DTSTART:${icsUtc(start)}`,
          `DTEND:${icsUtc(start + 15 * 60_000)}`,
          icsFold(`SUMMARY:${icsEsc(msg.title)}`),
          icsFold(`DESCRIPTION:${icsEsc(msg.body)}`),
          'TRANSP:TRANSPARENT',
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          icsFold(`DESCRIPTION:${icsEsc(msg.title)}`),
          'TRIGGER:PT0M',
          'END:VALARM',
          'END:VEVENT',
        );
        events++;
      }
    }
  }
  lines.push('END:VCALENDAR');
  return { ics: lines.join('\r\n') + '\r\n', events };
}

// ---------------------------------------------------------------- export

/** The shareable JSON format (also what the importer reads back). */
export function exportPlan(plan: Plan) {
  const { id: _id, createdAt: _c, updatedAt: _u, shopping: _s, ...rest } = plan;
  return { daybookPlan: 1, plan: rest };
}

/** Plain-text version that the importer can read back, and that reads well when pasted anywhere. */
export function planToText(plan: Plan): string {
  const lines = [`# ${plan.name}`, ''];
  if (plan.notes.trim()) lines.push(plan.notes.trim(), '');
  for (const d of plan.days) {
    lines.push(`## ${plan.schedule === 'weekly' ? dayTitle(plan, d).replace(' · ', ' – ') : d.label || 'Every day'}${d.rest ? ' (rest)' : ''}`);
    for (const it of d.items) {
      const bits = [
        it.time,
        it.title,
        it.sets ? `${it.sets}x${it.reps ?? ''}`.replace(/x$/, ' sets') : it.reps ? `${it.reps} reps` : null,
        it.load ? `@ ${it.load}` : null,
        it.duration,
        it.foods.length ? `: ${it.foods.join(', ')}` : null,
        it.kcal !== null ? `${it.kcal} kcal` : null,
        it.protein !== null ? `${it.protein}g protein` : null,
      ].filter(Boolean);
      lines.push(`- ${bits.join(' ').replace(' :', ':')}${it.detail ? ` (${it.detail})` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}
