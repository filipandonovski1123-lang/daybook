import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf, zonedToEpoch } from './dates';
import { chatPrompt, extract, parsePlan, parseTime, splitFoods, suggestMealTime, toPlan } from './planImport';
import { dayFor, dayResult, duePlanNotices, exportPlan, itemNotice, lastSets, logId, planStats, planToText, records, shoppingList, suggestedSets, type Plan, type PlanLog } from './plans';

const TZ = 'Australia/Sydney';
const NOW = Date.UTC(2026, 11, 1, 0, 0); // 1 Dec 2026, 11:00 in Sydney

const log = (plan: Plan, date: string, itemId: string, extra: Partial<PlanLog> = {}): PlanLog => ({
  id: logId(plan.id, date, itemId),
  planId: plan.id,
  date,
  itemId,
  status: 'done',
  reason: null,
  sets: [],
  note: '',
  value: null,
  at: 0,
  ...extra,
});
const logsMap = (l: PlanLog[]) => new Map(l.map((x) => [x.id, x]));

describe('time and number parsing', () => {
  it('reads times in common formats', () => {
    expect(parseTime('7:30 Breakfast')?.time).toBe('07:30');
    expect(parseTime('Dinner at 6pm')?.time).toBe('18:00');
    expect(parseTime('Lunch (12.30)')?.time).toBe('12:30');
    expect(parseTime('Run 6 am')?.time).toBe('06:00');
    expect(parseTime('19:00 – Gym')?.rest).toBe('– Gym');
  });
  it('does not mistake amounts for times', () => {
    expect(parseTime('Dumbbell press 3x10 @ 12.5 kg')).toBeNull();
    expect(parseTime('Walk 30 min')).toBeNull();
    expect(parseTime('2 eggs')).toBeNull();
  });
  it('pulls sets, reps, load, duration, rest and macros out of a line', () => {
    expect(extract('Bench press 4x8 @ 60kg (rest 90s)')).toMatchObject({ text: 'Bench press', sets: 4, reps: '8', load: '60 kg', restSec: 90 });
    expect(extract('Squats 3 sets of 10-12 reps')).toMatchObject({ text: 'Squats', sets: 3, reps: '10-12' });
    expect(extract('Plank 3 x 30 sec')).toMatchObject({ sets: 3, reps: '30' });
    expect(extract('Easy run 5 km')).toMatchObject({ text: 'Easy run', duration: '5 km' });
    expect(extract('Push-ups 3xAMRAP bodyweight')).toMatchObject({ sets: 3, reps: 'AMRAP', load: 'Bodyweight' });
    expect(extract('Oats 450 kcal, 20g protein')).toMatchObject({ kcal: 450, protein: 20 });
  });
  it('splits foods', () => {
    expect(splitFoods('oats, banana and peanut butter')).toEqual(['oats', 'banana', 'peanut butter']);
    expect(splitFoods('Chicken with rice + broccoli')).toEqual(['Chicken', 'rice', 'broccoli']);
  });
});

describe('importing plans', () => {
  it('reads a ChatGPT-style weekly workout', () => {
    const p = parsePlan(`# Strength Builder

A simple 3-day plan.

## Monday – Upper body
- 18:00 Bench press 4x8 @ 60 kg (rest 90s)
- Seated row 3x10 @ 45 kg
- Plank 3x30 sec

## Tuesday – Rest

## Wednesday – Lower body
1. Squat 4x6 @ 80kg
2. Romanian deadlift 3x8 @ 70 kg

**Friday: Full body**
- Push-ups 3x15
- Walking lunges 3x12 each leg
`);
    expect(p.kind).toBe('workout');
    expect(p.name).toBe('Strength Builder');
    expect(p.notes).toContain('3-day plan');
    expect(p.schedule).toBe('weekly');
    const mon = p.days.find((d) => d.weekday === 1)!;
    expect(mon.label).toBe('Upper body');
    expect(mon.items).toHaveLength(3);
    expect(mon.items[0]).toMatchObject({ title: 'Bench press', time: '18:00', sets: 4, reps: '8', load: '60 kg', restSec: 90 });
    expect(p.days.find((d) => d.weekday === 2)!.rest).toBe(true);
    expect(p.days.find((d) => d.weekday === 3)!.items.map((i) => i.title)).toEqual(['Squat', 'Romanian deadlift']);
    expect(p.days.find((d) => d.weekday === 5)!.items).toHaveLength(2);
  });

  it('reads a meal plan with meal lines, macros and a water goal', () => {
    const p = parsePlan(`Healthy week
Water: 8 glasses a day
Monday
- 07:30 Breakfast: oats, banana, peanut butter (450 kcal, 20g protein)
- 12:30 Lunch: chicken wrap, salad
- 15:30 Snack: yoghurt and berries
- 18:30 Dinner: salmon, rice, broccoli
Tuesday
- Breakfast: eggs on toast
- Dinner: lentil curry with rice
`);
    expect(p.kind).toBe('diet');
    expect(p.waterGoal).toBe(8);
    expect(p.schedule).toBe('weekly');
    const mon = p.days.find((d) => d.weekday === 1)!;
    expect(mon.items[0]).toMatchObject({ title: 'Breakfast', time: '07:30', foods: ['oats', 'banana', 'peanut butter'], kcal: 450, protein: 20 });
    expect(mon.items[2]!.foods).toEqual(['yoghurt', 'berries']);
    expect(p.days.find((d) => d.weekday === 2)!.items[1]!.foods).toEqual(['lentil curry', 'rice']);
  });

  it('reads meal headings with bullet foods under them', () => {
    const p = parsePlan(`Breakfast (7am):
- 2 eggs
- 1 slice wholegrain toast
Lunch:
- Tuna salad 350 kcal
`);
    expect(p.schedule).toBe('daily');
    expect(p.days[0]!.items).toHaveLength(2);
    expect(p.days[0]!.items[0]).toMatchObject({ title: 'Breakfast', time: '07:00', foods: ['2 eggs', '1 slice wholegrain toast'] });
    expect(p.days[0]!.items[1]).toMatchObject({ title: 'Lunch', kcal: 350 });
  });

  it('reads a Markdown table', () => {
    const p = parsePlan(`| Day | Exercise | Sets | Reps | Weight |
|-----|----------|------|------|--------|
| Monday | Squat | 5 | 5 | 100 |
| Monday | Bench Press | 5 | 5 | 70 |
| Thursday | Deadlift | 1 | 5 | 120 |
`);
    expect(p.schedule).toBe('weekly');
    const mon = p.days.find((d) => d.weekday === 1)!;
    expect(mon.items.map((i) => [i.title, i.sets, i.reps, i.load])).toEqual([
      ['Squat', 5, '5', '100 kg'],
      ['Bench Press', 5, '5', '70 kg'],
    ]);
    expect(p.days.find((d) => d.weekday === 4)!.items[0]!.title).toBe('Deadlift');
  });

  it('reads a CSV export from a spreadsheet', () => {
    const p = parsePlan(`day,time,meal,food,calories
Monday,08:00,Breakfast,"Greek yoghurt, granola",400
Monday,13:00,Lunch,Turkey sandwich,550
Wednesday,08:00,Breakfast,Smoothie,300`);
    expect(p.kind).toBe('diet');
    const mon = p.days.find((d) => d.weekday === 1)!;
    expect(mon.items[0]).toMatchObject({ title: 'Breakfast', time: '08:00', foods: ['Greek yoghurt', 'granola'], kcal: 400 });
    expect(p.warnings.join(' ')).toMatch(/spreadsheet/);
  });

  it('reads a numbered cycle with a rest day', () => {
    const p = parsePlan(`Day 1: Push
- Overhead press 3x8
Day 2: Pull
- Pull-ups 3x6
Day 3: Legs
- Squat 3x8
Day 4: Rest`);
    expect(p.schedule).toBe('cycle');
    expect(p.days.map((d) => [d.label, d.rest])).toEqual([
      ['Day 1: Push', false],
      ['Day 2: Pull', false],
      ['Day 3: Legs', false],
      ['Day 4: Rest', true],
    ]);
  });

  it('reads a plain list as an every-day plan, with inline weekday items', () => {
    const p = parsePlan('Stretch 10 min\nWalk 30 min\n');
    expect(p.schedule).toBe('daily');
    expect(p.days[0]!.items.map((i) => i.title)).toEqual(['Stretch', 'Walk']);
    const q = parsePlan('Monday: Run 5 km\nWednesday: Swim 30 min, Core 10 min\nSaturday: rest');
    expect(q.days.find((d) => d.weekday === 3)!.items.map((i) => i.title)).toEqual(['Swim', 'Core']);
    expect(q.days.find((d) => d.weekday === 6)!.rest).toBe(true);
  });

  it('round-trips its own JSON and text exports', () => {
    const src = toPlan(parsePlan('## Monday\n- 07:30 Breakfast: oats, milk\n## Thursday\n- 19:00 Dinner: pasta'), 'p1', '2026-11-30', NOW);
    const fromJson = parsePlan(JSON.stringify(exportPlan(src)));
    expect(fromJson.days.map((d) => [d.weekday, d.items.map((i) => [i.title, i.time, i.foods])])).toEqual(src.days.map((d) => [d.weekday, d.items.map((i) => [i.title, i.time, i.foods])]));
    const fromText = parsePlan(planToText(src));
    expect(fromText.days.map((d) => [d.weekday, d.items.map((i) => [i.title, i.time, i.foods])])).toEqual(src.days.map((d) => [d.weekday, d.items.map((i) => [i.title, i.time, i.foods])]));
  });

  it('never throws on junk and explains what it found', () => {
    expect(() => parsePlan('')).not.toThrow();
    expect(parsePlan('').warnings.join(' ')).toMatch(/No items/);
    expect(() => parsePlan('{"days": 3}')).not.toThrow();
    expect(() => parsePlan('|a|b|\n|--|--|\n|1|2|')).not.toThrow();
    expect(() => parsePlan('x'.repeat(600_000))).not.toThrow();
  });

  it('suggests usual meal times and has prompts for both kinds', () => {
    expect(suggestMealTime('Breakfast')).toBe('07:30');
    expect(suggestMealTime('Meal 3')).toBe('13:00');
    expect(suggestMealTime('Bench press')).toBeNull();
    expect(chatPrompt('diet')).toMatch(/Breakfast/);
    expect(chatPrompt('workout')).toMatch(/4x8/);
  });
});

describe('plan schedule and progress', () => {
  const weekly = toPlan(parsePlan('## Monday\n- 18:00 Squat 3x5\n- Plank 3x30 sec\n## Wednesday\n- 18:00 Run 5 km\n## Friday – rest'), 'w', '2026-11-23', NOW);
  const cycle = toPlan(parsePlan('Day 1\n- A\nDay 2\n- B\nDay 3: Rest'), 'c', '2026-11-30', NOW);

  it('finds the day for a date', () => {
    expect(weekdayOf('2026-11-30')).toBe(1);
    expect(dayFor(weekly, '2026-11-30')!.items[0]!.title).toBe('Squat');
    expect(dayFor(weekly, '2026-12-01')).toBeNull();
    expect(dayFor(weekly, '2026-11-16')).toBeNull(); // before the start
    expect(dayFor({ ...weekly, active: false }, '2026-11-30')).toBeNull();
    expect(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((d) => dayFor(cycle, d)!.label)).toEqual(['Day 1', 'Day 2', 'Day 3: Rest', 'Day 1']);
  });

  it('counts streaks without punishing rest or excused skips', () => {
    const [sq, pl] = weekly.days.find((d) => d.weekday === 1)!.items;
    const run = weekly.days.find((d) => d.weekday === 3)!.items[0]!;
    const logs = logsMap([
      log(weekly, '2026-11-23', sq!.id),
      log(weekly, '2026-11-23', pl!.id),
      log(weekly, '2026-11-25', run.id, { status: 'skipped', reason: 'ill' }),
      log(weekly, '2026-11-30', sq!.id),
      log(weekly, '2026-11-30', pl!.id),
    ]);
    const s = planStats(weekly, logs, '2026-12-02'); // Wednesday, run not done yet
    expect(s.streak).toBe(3);
    expect(s.sessions).toBe(2);
    expect(s.week).toBe(1);
    expect(dayResult(weekly, logs, '2026-11-25')).toMatchObject({ planned: 1, skipped: 1 });
    const later = planStats(weekly, logs, '2026-12-03'); // Wednesday's run was missed
    expect(later.streak).toBe(0);
    expect(later.best).toBe(3);
  });

  it('tracks records and pre-fills last time’s sets', () => {
    const sq = weekly.days.find((d) => d.weekday === 1)!.items[0]!;
    const logs = [log(weekly, '2026-11-23', sq.id, { sets: [{ reps: 5, load: 80 }, { reps: 5, load: 85 }] }), log(weekly, '2026-11-30', sq.id, { sets: [{ reps: 5, load: 90 }] })];
    const r = records(weekly, logs);
    expect(r[0]).toMatchObject({ title: 'Squat', bestLoad: 90, sessions: 2, lastDate: '2026-11-30' });
    expect(r[0]!.bestE1rm).toBe(105);
    expect(lastSets(weekly, logs, sq, '2026-11-30')!.sets).toHaveLength(2);
    expect(suggestedSets(sq, null)).toEqual([
      { reps: 5, load: null },
      { reps: 5, load: null },
      { reps: 5, load: null },
    ]);
  });

  it('builds a weekly shopping list', () => {
    const diet = toPlan(parsePlan('## Monday\n- Breakfast: oats, banana\n## Tuesday\n- Breakfast: 2 bananas, yoghurt\n## Sunday\n- Dinner: pasta'), 'd', '2026-11-23', NOW);
    const list = shoppingList(diet, '2026-12-02');
    expect(list.map((x) => [x.name, x.count])).toEqual([
      ['Banana', 2],
      ['Oats', 1],
      ['Pasta', 1],
      ['Yoghurt', 1],
    ]);
  });
});

describe('plan notifications', () => {
  const settings = { timezone: TZ, quietHours: { enabled: true, start: '22:00', end: '06:00' } };
  const plan = toPlan(parsePlan('- 09:30 Breakfast: oats\n- 11:00 Snack: apple\n- 12:30 Lunch: soup'), 'n', '2026-11-01', NOW);

  it('fires due items once, skips ticked ones, and keeps names private by default', () => {
    const [b, s] = plan.days[0]!.items;
    const at = zonedToEpoch('2026-12-01', '11:05', TZ);
    const due = duePlanNotices([plan], new Map(), settings, at, new Set());
    expect(due.map((d) => d.key)).toEqual([`plan:n:${b!.id}`, `plan:n:${s!.id}`]);
    expect(due[0]!.body).not.toMatch(/oats|Breakfast/);
    expect(duePlanNotices([plan], new Map(), settings, at, new Set([`plan:n:${b!.id}|2026-12-01`])).map((d) => d.key)).toEqual([`plan:n:${s!.id}`]);
    const ticked = logsMap([log(plan, '2026-12-01', s!.id)]);
    expect(duePlanNotices([plan], ticked, settings, at, new Set()).map((d) => d.key)).toEqual([`plan:n:${b!.id}`]);
    expect(itemNotice({ ...plan, notify: { ...plan.notify, showNames: true } }, b!).title).toBe('Breakfast');
  });

  it('honours lead time, summaries and paused plans', () => {
    const p = { ...plan, notify: { ...plan.notify, leadMin: 15, summaryAt: '08:00' as const } };
    const due = duePlanNotices([p], new Map(), settings, zonedToEpoch('2026-12-01', '09:16', TZ), new Set());
    expect(due.map((d) => d.title)).toEqual(['Today’s meals', 'Meal reminder']);
    expect(duePlanNotices([{ ...p, active: false }], new Map(), settings, zonedToEpoch('2026-12-01', '09:16', TZ), new Set())).toEqual([]);
    expect(addDays('2026-12-01', 1)).toBe('2026-12-02');
  });
});
