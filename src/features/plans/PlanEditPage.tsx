import clsx from 'clsx';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Button, Field, Input, PageHeader, Segmented, Switch, Textarea } from '../../components/ui';
import { savePlan } from '../../db/planActions';
import { newId } from '../../db/db';
import { suggestMealTime, splitFoods } from '../../domain/planImport';
import { blankItem, WEEK_ORDER, WEEKDAYS, type Plan, type PlanDay, type PlanItem, type PlanKind, type PlanSchedule } from '../../domain/plans';
import type { LocalTime } from '../../domain/types';
import { useAction, useApp } from '../../lib/appData';

export function PlanEditPage() {
  const { id } = useParams();
  const { data } = useApp();
  const plan = data.plans.find((p) => p.id === id);
  if (!plan) return <Navigate to="/plans" replace />;
  return <Editor key={plan.id} initial={plan} />;
}

const blankDay = (label = '', weekday: number | null = null): PlanDay => ({ id: newId('d').slice(0, 40), label, weekday, rest: false, items: [] });
const short = () => newId('i').slice(0, 40);

/** Reshape days when the schedule type changes, keeping every item. */
function reschedule(days: PlanDay[], to: PlanSchedule): PlanDay[] {
  if (to === 'daily') {
    const first = days.find((d) => !d.rest && d.items.length) ?? days[0] ?? blankDay();
    return [{ ...first, label: 'Every day', weekday: null, rest: false }];
  }
  if (to === 'cycle') return days.map((d, i) => ({ ...d, weekday: null, label: d.label || (d.weekday !== null ? WEEKDAYS[d.weekday]! : `Day ${i + 1}`) }));
  // weekly: keep days that already have a weekday, give the rest Monday, Tuesday… in order.
  const free = WEEK_ORDER.filter((w) => !days.some((d) => d.weekday === w));
  return days
    .map((d) => (d.weekday !== null ? d : free.length ? { ...d, weekday: free.shift()!, label: /^day\s/i.test(d.label) ? d.label.replace(/^day\s*\w+:?\s*/i, '') : d.label } : null))
    .filter((d): d is PlanDay => d !== null);
}

function Editor({ initial }: { initial: Plan }) {
  const navigate = useNavigate();
  const [p, setP] = useState<Plan>(() => structuredClone(initial));
  const [allTime, setAllTime] = useState<LocalTime | ''>('');
  const save = useAction(async () => (await savePlan(p), true), { success: 'Saved' });
  const set = (patch: Partial<Plan>) => setP((cur) => ({ ...cur, ...patch }));
  const setDay = (id: string, patch: Partial<PlanDay>) => setP((cur) => ({ ...cur, days: cur.days.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));

  // Weekly plans always show all seven weekdays, so there's nothing to add or arrange.
  const weekly = p.schedule === 'weekly';
  const slots: { day: PlanDay | null; weekday: number | null }[] = weekly ? WEEK_ORDER.map((w) => ({ day: p.days.find((d) => d.weekday === w) ?? null, weekday: w })) : p.days.map((d) => ({ day: d, weekday: null }));
  const ensureWeekday = (w: number): string => {
    const found = p.days.find((d) => d.weekday === w);
    if (found) return found.id;
    const d = blankDay('', w);
    setP((cur) => ({ ...cur, days: [...cur.days, d] }));
    return d.id;
  };
  const itemCount = p.days.reduce((n, d) => n + d.items.length, 0);

  const copyTo = (from: PlanDay, targets: number[]) =>
    setP((cur) => {
      let days = cur.days;
      for (const w of targets) {
        const items = from.items.map((i) => ({ ...structuredClone(i), id: short() }));
        const existing = days.find((d) => d.weekday === w);
        days = existing ? days.map((d) => (d.id === existing.id ? { ...d, items, rest: false, label: from.label } : d)) : [...days, { ...blankDay(from.label, w), items }];
      }
      return { ...cur, days };
    });

  const applyTime = () => {
    if (!allTime) return;
    setP((cur) => ({ ...cur, days: cur.days.map((d) => (d.items[0] ? { ...d, items: d.items.map((it, i) => (i === 0 ? { ...it, time: allTime } : it)) } : d)) }));
  };
  const mealTimes = () => setP((cur) => ({ ...cur, days: cur.days.map((d) => ({ ...d, items: d.items.map((it) => (it.time ? it : { ...it, time: suggestMealTime(it.title) })) })) }));

  return (
    <div>
      <Link to={`/plans/${p.id}`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Back without saving
      </Link>
      <PageHeader title="Edit plan" />

      <div className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-card md:p-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Name" htmlFor="ep-name">
            <Input id="ep-name" value={p.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Type">
            <Segmented<PlanKind>
              label="Plan type"
              value={p.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: 'workout', label: 'Workout' },
                { value: 'diet', label: 'Meal plan' },
              ]}
            />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Repeats" hint={p.schedule === 'weekly' ? 'Each weekday has its own list.' : p.schedule === 'cycle' ? 'Day 1, Day 2… then starts again, whatever the weekday.' : 'The same list every day.'}>
            <Segmented<PlanSchedule>
              label="Repeats"
              value={p.schedule}
              onChange={(s) => set({ schedule: s, days: reschedule(p.days, s) })}
              options={[
                { value: 'weekly', label: 'By weekday' },
                { value: 'cycle', label: 'In a cycle' },
                { value: 'daily', label: 'Every day' },
              ]}
            />
          </Field>
          <Field label={p.schedule === 'cycle' ? 'Day 1 falls on' : 'Starts'} htmlFor="ep-start">
            <Input id="ep-start" type="date" value={p.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} />
          </Field>
        </div>
        {p.kind === 'diet' && (
          <Field label="Water goal (glasses a day)" htmlFor="ep-water" hint="Leave empty to hide the water tracker.">
            <Input id="ep-water" type="number" min={0} max={30} className="w-28" value={p.waterGoal ?? ''} onChange={(e) => set({ waterGoal: e.target.value === '' ? null : Math.max(0, Math.min(30, Math.round(Number(e.target.value)))) })} />
          </Field>
        )}
        <Field label="Notes" htmlFor="ep-notes">
          <Textarea id="ep-notes" rows={3} maxLength={4000} value={p.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Goals, how to progress, anything to remember" />
        </Field>
        <Switch checked={p.active} onChange={(active) => set({ active })} label="Active" description="Paused plans don’t show on Today and send no reminders." />
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-2">
        {p.kind === 'diet' ? (
          <Button size="sm" onClick={mealTimes}>
            Fill in usual meal times
          </Button>
        ) : (
          <>
            <label className="text-[13px] text-ink-2" htmlFor="ep-all-time">
              Same start time every day
            </label>
            <Input id="ep-all-time" type="time" className="h-8 w-32" value={allTime} onChange={(e) => setAllTime(e.target.value as LocalTime | '')} />
            <Button size="sm" onClick={applyTime} disabled={!allTime}>
              Apply
            </Button>
          </>
        )}
      </div>

      <ol className="mt-4 space-y-3">
        {slots.map(({ day, weekday }, idx) => (
          <li key={day?.id ?? `w${weekday}`} className="rounded-xl border border-line bg-surface p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-24 font-medium">{weekday !== null ? WEEKDAYS[weekday] : p.schedule === 'daily' ? 'Every day' : `Day ${idx + 1}`}</p>
              <Input
                aria-label="Day name"
                className="h-8 min-w-0 flex-1"
                placeholder={weekday !== null ? 'Name, e.g. Upper body (optional)' : 'Name (optional)'}
                maxLength={60}
                value={day?.label ?? ''}
                onChange={(e) => setDay(day?.id ?? ensureWeekday(weekday!), { label: e.target.value })}
              />
              {p.schedule === 'cycle' && day && (
                <label className="flex items-center gap-1.5 text-[13px] text-ink-2">
                  <input type="checkbox" checked={day.rest} onChange={(e) => setDay(day.id, { rest: e.target.checked })} />
                  Rest
                </label>
              )}
              {!weekly && p.schedule === 'cycle' && day && (
                <span className="flex">
                  <IconBtn label="Move day up" disabled={idx === 0} onClick={() => setP((c) => ({ ...c, days: move(c.days, idx, -1) }))}>
                    <ArrowUp className="size-3.5" />
                  </IconBtn>
                  <IconBtn label="Move day down" disabled={idx === p.days.length - 1} onClick={() => setP((c) => ({ ...c, days: move(c.days, idx, 1) }))}>
                    <ArrowDown className="size-3.5" />
                  </IconBtn>
                  <IconBtn label="Delete day" disabled={p.days.length <= 1} onClick={() => setP((c) => ({ ...c, days: c.days.filter((d) => d.id !== day.id) }))}>
                    <Trash2 className="size-3.5" />
                  </IconBtn>
                </span>
              )}
            </div>
            {day && !day.rest && (
              <ItemsEditor
                kind={p.kind}
                items={day.items}
                onChange={(items) => setDay(day.id, { items })}
              />
            )}
            {(!day || (!day.rest && !day.items.length)) && weekly && (
              <Button size="sm" variant="ghost" className="mt-2" icon={<Plus className="size-3.5" />} onClick={() => setDay(ensureWeekday(weekday!), { rest: false, items: [blankItem(short())] })}>
                Add {p.kind === 'diet' ? 'a meal' : 'an exercise'}
              </Button>
            )}
            {weekly && day && day.items.length > 0 && <CopyDay day={day} onCopy={(ws) => copyTo(day, ws)} />}
          </li>
        ))}
      </ol>
      {p.schedule === 'cycle' && (
        <Button className="mt-3" size="sm" icon={<Plus className="size-3.5" />} disabled={p.days.length >= 60} onClick={() => set({ days: [...p.days, blankDay(`Day ${p.days.length + 1}`)] })}>
          Add a day
        </Button>
      )}

      <div className="sticky bottom-[calc(70px+env(safe-area-inset-bottom))] mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/95 px-4 py-3 shadow-pop backdrop-blur md:bottom-4">
        <Button
          variant="primary"
          busy={save.busy}
          disabled={!p.name.trim() || !itemCount}
          onClick={() =>
            void save.run().then((r) => {
              if (r !== undefined) navigate(`/plans/${p.id}`);
            })
          }
        >
          Save changes
        </Button>
        <Link to={`/plans/${p.id}`} className="text-[13px] text-ink-2 hover:text-ink">
          Cancel
        </Link>
        <span className="ml-auto text-[12px] text-ink-3">{itemCount} items</span>
      </div>
    </div>
  );
}

const move = <T,>(arr: T[], i: number, by: number): T[] => {
  const j = i + by;
  if (j < 0 || j >= arr.length) return arr;
  const out = [...arr];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

function IconBtn({ label, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-30" {...rest}>
      {children}
    </button>
  );
}

function CopyDay({ day, onCopy }: { day: PlanDay; onCopy: (weekdays: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  if (!open)
    return (
      <Button size="sm" variant="ghost" className="mt-2" icon={<Copy className="size-3.5" />} onClick={() => setOpen(true)}>
        Copy to other days
      </Button>
    );
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-2 p-2.5">
      <span className="mr-1 text-[12.5px] text-ink-2">Copy to:</span>
      {WEEK_ORDER.filter((w) => w !== day.weekday).map((w) => (
        <button
          key={w}
          type="button"
          aria-pressed={picked.includes(w)}
          onClick={() => setPicked((c) => (c.includes(w) ? c.filter((x) => x !== w) : [...c, w]))}
          className={clsx('rounded-full border px-2.5 py-1 text-[12.5px]', picked.includes(w) ? 'border-slate bg-slate-soft text-slate' : 'border-line bg-surface text-ink-2')}
        >
          {WEEKDAYS[w]!.slice(0, 3)}
        </button>
      ))}
      <Button
        size="sm"
        variant="primary"
        disabled={!picked.length}
        onClick={() => {
          onCopy(picked);
          setOpen(false);
          setPicked([]);
        }}
      >
        Copy
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      <p className="w-full text-[11.5px] text-ink-3">Replaces what those days had.</p>
    </div>
  );
}

function ItemsEditor({ kind, items, onChange }: { kind: PlanKind; items: PlanItem[]; onChange: (items: PlanItem[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const update = (id: string, patch: Partial<PlanItem>) => onChange(items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  return (
    <div className="mt-3">
      <ul className="space-y-2">
        {items.map((it, i) => (
          <li key={it.id} className="rounded-lg border border-line">
            <div className="flex items-center gap-1.5 p-1.5">
              <Input aria-label="Time" type="time" className="h-9 w-[7.5rem] shrink-0 px-2 text-[13px]" value={it.time ?? ''} onChange={(e) => update(it.id, { time: (e.target.value || null) as LocalTime | null })} />
              <Input aria-label={kind === 'diet' ? 'Meal' : 'Exercise'} className="h-9 min-w-0 flex-1" maxLength={160} value={it.title} placeholder={kind === 'diet' ? 'e.g. Lunch' : 'e.g. Squat'} onChange={(e) => update(it.id, { title: e.target.value })} />
              <IconBtn label={open === it.id ? 'Hide details' : 'Details'} aria-expanded={open === it.id} onClick={() => setOpen(open === it.id ? null : it.id)}>
                <ChevronDown className={clsx('size-4 transition-transform', open === it.id && 'rotate-180')} />
              </IconBtn>
              <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange(move(items, i, -1))}>
                <ArrowUp className="size-3.5" />
              </IconBtn>
              <IconBtn label="Remove" onClick={() => onChange(items.filter((x) => x.id !== it.id))}>
                <Trash2 className="size-3.5" />
              </IconBtn>
            </div>
            {open === it.id && (
              <div className="grid gap-2.5 border-t border-line p-3 sm:grid-cols-2">
                {kind === 'workout' ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Sets" htmlFor={`s-${it.id}`}>
                        <Input id={`s-${it.id}`} type="number" min={1} max={50} value={it.sets ?? ''} onChange={(e) => update(it.id, { sets: e.target.value === '' ? null : Math.max(1, Math.min(50, Math.round(Number(e.target.value)))) })} />
                      </Field>
                      <Field label="Reps" htmlFor={`r-${it.id}`}>
                        <Input id={`r-${it.id}`} maxLength={20} value={it.reps ?? ''} placeholder="8 or 8-10" onChange={(e) => update(it.id, { reps: e.target.value || null })} />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Weight" htmlFor={`l-${it.id}`}>
                        <Input id={`l-${it.id}`} maxLength={30} value={it.load ?? ''} placeholder="60 kg" onChange={(e) => update(it.id, { load: e.target.value || null })} />
                      </Field>
                      <Field label="Time or distance" htmlFor={`d-${it.id}`}>
                        <Input id={`d-${it.id}`} maxLength={30} value={it.duration ?? ''} placeholder="30 min" onChange={(e) => update(it.id, { duration: e.target.value || null })} />
                      </Field>
                    </div>
                    <Field label="Rest between sets (seconds)" htmlFor={`rs-${it.id}`}>
                      <Input id={`rs-${it.id}`} type="number" min={0} max={1800} value={it.restSec ?? ''} placeholder="90" onChange={(e) => update(it.id, { restSec: e.target.value === '' ? null : Math.max(0, Math.min(1800, Math.round(Number(e.target.value)))) })} />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field label="Foods (comma-separated)" htmlFor={`f-${it.id}`} className="sm:col-span-2" hint="These build your shopping list.">
                      <Input id={`f-${it.id}`} defaultValue={it.foods.join(', ')} placeholder="oats, banana, milk" onBlur={(e) => update(it.id, { foods: splitFoods(e.target.value) })} />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="kcal" htmlFor={`k-${it.id}`}>
                        <Input id={`k-${it.id}`} type="number" min={0} max={10000} value={it.kcal ?? ''} onChange={(e) => update(it.id, { kcal: e.target.value === '' ? null : Math.max(0, Math.min(10000, Number(e.target.value))) })} />
                      </Field>
                      <Field label="Protein (g)" htmlFor={`p-${it.id}`}>
                        <Input id={`p-${it.id}`} type="number" min={0} max={1000} value={it.protein ?? ''} onChange={(e) => update(it.id, { protein: e.target.value === '' ? null : Math.max(0, Math.min(1000, Number(e.target.value))) })} />
                      </Field>
                    </div>
                  </>
                )}
                <Field label="Notes" htmlFor={`n-${it.id}`} className="sm:col-span-2">
                  <Input id={`n-${it.id}`} maxLength={1000} value={it.detail} placeholder={kind === 'diet' ? 'Recipe link, portion, swap ideas' : 'Form cues, tempo, swaps'} onChange={(e) => update(it.id, { detail: e.target.value })} />
                </Field>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="ghost"
        className="mt-2"
        icon={<Plus className="size-3.5" />}
        disabled={items.length >= 60}
        onClick={() => {
          const it = blankItem(short());
          onChange([...items, it]);
          setOpen(null);
        }}
      >
        Add {kind === 'diet' ? 'a meal' : 'an exercise'}
      </Button>
    </div>
  );
}

