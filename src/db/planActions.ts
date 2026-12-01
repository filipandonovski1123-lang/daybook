import { addDays, weekStart } from '../domain/dates';
import { toPlan, type ParsedPlan } from '../domain/planImport';
import { logId, planSchema, WATER, type BodyLog, type LoggedSet, type Plan, type PlanLog, type SkipReason } from '../domain/plans';
import type { IsoDate } from '../domain/types';
import { db, newId } from './db';
import { UserError } from './errors';

/** Saves a freshly imported plan and returns its id. */
export async function createPlan(parsed: ParsedPlan, startDate: IsoDate, now = Date.now()): Promise<string> {
  if ((await db.plans.count()) >= 200) throw new UserError('You have 200 plans already. Delete some you no longer use first.');
  const plan = toPlan(parsed, newId('plan'), startDate, now);
  await db.plans.add(plan);
  return plan.id;
}

/** Validates and saves an edited plan. Ticks for items that no longer exist are removed. */
export async function savePlan(plan: Plan, now = Date.now()): Promise<void> {
  if (!plan.name.trim()) throw new UserError('Give the plan a name.');
  // Rows left blank in the editor are dropped rather than blocking the save.
  const tidy: Plan = {
    ...plan,
    name: plan.name.trim(),
    days: plan.days.map((d) => ({ ...d, label: d.label.trim(), items: d.items.map((i) => ({ ...i, title: i.title.trim() })).filter((i) => i.title) })),
  };
  if (!tidy.days.some((d) => d.items.length)) throw new UserError('Add at least one meal or exercise.');
  const r = planSchema.safeParse({ ...tidy, updatedAt: now });
  if (!r.success) {
    const i = r.error.issues[0];
    const where = i?.path.includes('days') ? ` (${i.path.includes('items') ? 'an item' : 'a day'})` : '';
    throw new UserError(i ? `Can’t save${where}: ${i.message.replace(/^Too big: expected string to have <=(\d+) characters$/, 'keep it under $1 characters')}` : 'Can’t save this plan.');
  }
  const ids = new Set(r.data.days.flatMap((d) => d.items.map((i) => i.id)));
  ids.add(WATER);
  await db.transaction('rw', db.plans, db.planLogs, async () => {
    await db.plans.put(r.data);
    const stale = (await db.planLogs.where('planId').equals(plan.id).toArray()).filter((l) => !ids.has(l.itemId)).map((l) => l.id);
    if (stale.length) await db.planLogs.bulkDelete(stale);
  });
}

export async function updatePlan(id: string, patch: Partial<Plan>, now = Date.now()): Promise<void> {
  const cur = await db.plans.get(id);
  if (!cur) throw new UserError('That plan no longer exists.');
  await savePlan({ ...cur, ...patch, id }, now);
}

export async function duplicatePlan(id: string, now = Date.now()): Promise<string> {
  const cur = await db.plans.get(id);
  if (!cur) throw new UserError('That plan no longer exists.');
  const copy: Plan = { ...structuredClone(cur), id: newId('plan'), name: `${cur.name} (copy)`.slice(0, 80), createdAt: now, updatedAt: now, shopping: { week: null, done: [] } };
  await db.plans.add(copy);
  return copy.id;
}

/** Deletes a plan and everything logged against it. */
export async function deletePlan(id: string): Promise<void> {
  await db.transaction('rw', db.plans, db.planLogs, db.notificationLog, async () => {
    await db.plans.delete(id);
    await db.planLogs.where('planId').equals(id).delete();
  });
}

/** Restores a plan and its logs (for Undo after delete). */
export async function restorePlan(plan: Plan, logs: PlanLog[]): Promise<void> {
  await db.transaction('rw', db.plans, db.planLogs, async () => {
    await db.plans.put(plan);
    await db.planLogs.bulkPut(logs);
  });
}

const base = (planId: string, date: IsoDate, itemId: string, now: number): PlanLog => ({ id: logId(planId, date, itemId), planId, date, itemId, status: 'done', reason: null, sets: [], note: '', value: null, at: now });

/** Tick or untick one item. Returns what was there before, so the UI can offer Undo. */
export async function toggleItem(planId: string, date: IsoDate, itemId: string, today: IsoDate, now = Date.now()): Promise<{ done: boolean; prev: PlanLog | null }> {
  if (date > today) throw new UserError('Future days can’t be ticked off yet.');
  const id = logId(planId, date, itemId);
  const cur = (await db.planLogs.get(id)) ?? null;
  if (cur?.status === 'done') {
    await db.planLogs.delete(id);
    return { done: false, prev: cur };
  }
  await db.planLogs.put({ ...(cur ?? base(planId, date, itemId, now)), status: 'done', reason: null, at: now });
  return { done: true, prev: cur };
}

export async function putLog(log: PlanLog): Promise<void> {
  await db.planLogs.put(log);
}

/** Tick every item of a day at once ("Done all"). */
export async function completeDay(planId: string, date: IsoDate, itemIds: string[], today: IsoDate, now = Date.now()): Promise<void> {
  if (date > today) throw new UserError('Future days can’t be ticked off yet.');
  await db.transaction('rw', db.planLogs, async () => {
    for (const itemId of itemIds) {
      const cur = await db.planLogs.get(logId(planId, date, itemId));
      if (cur?.status !== 'done') await db.planLogs.put({ ...(cur ?? base(planId, date, itemId, now)), status: 'done', reason: null, at: now });
    }
  });
}

export async function skipItem(planId: string, date: IsoDate, itemId: string, reason: SkipReason, now = Date.now()): Promise<void> {
  const cur = await db.planLogs.get(logId(planId, date, itemId));
  await db.planLogs.put({ ...(cur ?? base(planId, date, itemId, now)), status: 'skipped', reason, at: now });
}

export async function skipDay(planId: string, date: IsoDate, itemIds: string[], reason: SkipReason, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.planLogs, async () => {
    for (const itemId of itemIds) {
      const cur = await db.planLogs.get(logId(planId, date, itemId));
      if (cur?.status !== 'done') await db.planLogs.put({ ...(cur ?? base(planId, date, itemId, now)), status: 'skipped', reason, at: now });
    }
  });
}

export async function clearItem(planId: string, date: IsoDate, itemId: string): Promise<void> {
  await db.planLogs.delete(logId(planId, date, itemId));
}

/** Saves the sets for an exercise and marks it done. */
export async function logSets(planId: string, date: IsoDate, itemId: string, sets: LoggedSet[], note: string, today: IsoDate, now = Date.now()): Promise<void> {
  if (date > today) throw new UserError('Future days can’t be logged yet.');
  const cur = await db.planLogs.get(logId(planId, date, itemId));
  const clean = sets.filter((s) => s.reps !== null || s.load !== null).slice(0, 50);
  await db.planLogs.put({ ...(cur ?? base(planId, date, itemId, now)), status: 'done', reason: null, sets: clean, note: note.slice(0, 500), at: now });
}

export async function setWater(planId: string, date: IsoDate, glasses: number, today: IsoDate, now = Date.now()): Promise<void> {
  if (date > today) throw new UserError('Future days can’t be logged yet.');
  const n = Math.max(0, Math.min(30, Math.round(glasses)));
  const id = logId(planId, date, WATER);
  if (n === 0) await db.planLogs.delete(id);
  else await db.planLogs.put({ ...base(planId, date, WATER, now), value: n });
}

export async function toggleShopping(planId: string, key: string, today: IsoDate): Promise<void> {
  const plan = await db.plans.get(planId);
  if (!plan) return;
  const week = weekStart(today);
  const done = plan.shopping.week === week ? plan.shopping.done : [];
  const next = done.includes(key) ? done.filter((k) => k !== key) : [...done, key].slice(-400);
  await db.plans.update(planId, { shopping: { week, done: next } });
}

export async function resetShopping(planId: string, today: IsoDate): Promise<void> {
  await db.plans.update(planId, { shopping: { week: weekStart(today), done: [] } });
}

/** Moves the plan's first day so that `day` lines up with `date` (cycle plans): "start from Day 3 today". */
export async function alignCycle(planId: string, dayIndex: number, date: IsoDate): Promise<void> {
  const plan = await db.plans.get(planId);
  if (!plan) return;
  await updatePlan(planId, { startDate: addDays(date, -dayIndex), active: true });
}

export async function logBody(date: IsoDate, weight: number, unit: 'kg' | 'lb', today: IsoDate, now = Date.now()): Promise<void> {
  if (date > today) throw new UserError('Future days can’t be logged.');
  if (!(weight >= 20 && weight <= 500)) throw new UserError('Enter a weight between 20 and 500.');
  const entry: BodyLog = { id: date, date, weight: Math.round(weight * 10) / 10, unit, at: now };
  await db.bodyLogs.put(entry);
}

export async function deleteBody(date: IsoDate): Promise<void> {
  await db.bodyLogs.delete(date);
}
