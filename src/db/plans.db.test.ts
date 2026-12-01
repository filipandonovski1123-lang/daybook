import { beforeEach, describe, expect, it } from 'vitest';
import { PLAN_TEMPLATES } from '../data/planTemplates';
import { parsePlan } from '../domain/planImport';
import { logId, WATER } from '../domain/plans';
import { exportData, importData, parseBackup } from './backup';
import { db } from './db';
import * as P from './planActions';

const TODAY = '2026-12-01';

describe('plan templates', () => {
  it('all import cleanly with the right type, times and no warnings about missing items', () => {
    for (const t of PLAN_TEMPLATES) {
      const p = parsePlan(t.text);
      expect(p.kind, t.id).toBe(t.kind);
      expect(p.name, t.id).toBe(t.name);
      const items = p.days.flatMap((d) => d.items);
      expect(items.length, t.id).toBeGreaterThan(2);
      expect(items.some((i) => i.time), t.id).toBe(true);
      expect(p.warnings.join(' '), t.id).not.toMatch(/No items/);
      if (t.kind === 'diet') expect(p.waterGoal, t.id).toBe(8);
      // Intro sentences become notes, never days or items.
      expect(p.days.every((d) => d.items.every((i) => !/[.!?]$/.test(i.title))), t.id).toBe(true);
      if (t.id === 'ppl') expect(p.days.map((d) => d.label)).toEqual(['Day 1: Push', 'Day 2: Pull', 'Day 3: Legs', 'Day 4: Rest']);
    }
  });
});

describe('plan storage', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it('creates, ticks, logs sets, skips and survives a backup round trip', async () => {
    const id = await P.createPlan(parsePlan('## Monday\n- 18:00 Squat 3x5 @ 80 kg\n- Plank 3x30 sec\n## Thursday\n- Run 5 km'), '2026-11-30');
    const plan = (await db.plans.get(id))!;
    const [squat, plank] = plan.days[0]!.items;
    expect((await P.toggleItem(id, '2026-11-30', plank!.id, TODAY)).done).toBe(true);
    await P.logSets(id, '2026-11-30', squat!.id, [{ reps: 5, load: 80 }, { reps: null, load: null }], 'felt good', TODAY);
    expect((await db.planLogs.get(logId(id, '2026-11-30', squat!.id)))!.sets).toEqual([{ reps: 5, load: 80 }]);
    await expect(P.toggleItem(id, '2026-12-07', plank!.id, TODAY)).rejects.toThrow(/Future/);
    await P.skipDay(id, '2026-12-03', plan.days[1]!.items.map((i) => i.id), 'ill');
    expect((await db.planLogs.where('planId').equals(id).toArray()).map((l) => l.status).sort()).toEqual(['done', 'done', 'skipped']);
    await P.logBody(TODAY, 72.46, 'kg', TODAY);

    const parsed = parseBackup(JSON.stringify(await exportData(false)));
    expect(parsed.ok).toBe(true);
    await db.plans.clear();
    await db.planLogs.clear();
    await db.bodyLogs.clear();
    if (parsed.ok) await importData(parsed.backup);
    expect(await db.plans.count()).toBe(1);
    expect(await db.planLogs.count()).toBe(3);
    expect((await db.bodyLogs.get(TODAY))!.weight).toBe(72.5);
  });

  it('drops ticks for removed items on save, keeps water, and deletes with undo', async () => {
    const id = await P.createPlan(parsePlan('- 08:00 Breakfast: oats\n- 13:00 Lunch: soup'), '2026-11-01');
    const plan = (await db.plans.get(id))!;
    const [b, l] = plan.days[0]!.items;
    await P.toggleItem(id, TODAY, b!.id, TODAY);
    await P.toggleItem(id, TODAY, l!.id, TODAY);
    await P.setWater(id, TODAY, 3, TODAY);
    await P.savePlan({ ...plan, days: [{ ...plan.days[0]!, items: [b!] }] });
    const ids = (await db.planLogs.toArray()).map((x) => x.itemId).sort();
    expect(ids).toEqual([WATER, b!.id].sort());

    const logs = await db.planLogs.toArray();
    await P.deletePlan(id);
    expect(await db.plans.count()).toBe(0);
    expect(await db.planLogs.count()).toBe(0);
    await P.restorePlan(plan, logs);
    expect(await db.planLogs.count()).toBe(2);
  });

  it('rejects invalid edits with a readable message', async () => {
    const id = await P.createPlan(parsePlan('- Walk 20 min'), TODAY);
    await expect(P.updatePlan(id, { name: '' })).rejects.toThrow(/name/);
    const plan = (await db.plans.get(id))!;
    await P.savePlan({ ...plan, days: [{ ...plan.days[0]!, items: [...plan.days[0]!.items, { ...plan.days[0]!.items[0]!, id: 'blank', title: '  ' }] }] });
    expect((await db.plans.get(id))!.days[0]!.items.map((i) => i.title)).toEqual(['Walk']);
    await expect(P.savePlan({ ...plan, days: [{ ...plan.days[0]!, items: [] }] })).rejects.toThrow(/at least one/);
  });
});
