import clsx from 'clsx';
import { Check, ChevronDown, CupSoda, Dumbbell, Minus, Pause, Play, Plus, RotateCcw, Salad, Timer, Trash2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Input } from '../../components/ui';
import { clearItem, completeDay, logSets, putLog, setWater, skipDay, skipItem, toggleItem } from '../../db/planActions';
import { formatDate, formatTime } from '../../domain/dates';
import { dayFor, dayResult, dayTitle, dayTotals, lastSets, logId, SKIP_LABEL, suggestedSets, volume, WATER, type LoggedSet, type Plan, type PlanItem, type PlanKind, type SkipReason } from '../../domain/plans';
import type { IsoDate } from '../../domain/types';
import { useAction, useApp } from '../../lib/appData';
import { useToast } from '../../lib/toast';

export function KindIcon({ kind, className }: { kind: PlanKind; className?: string }) {
  const I = kind === 'diet' ? Salad : Dumbbell;
  return <I className={clsx('size-[17px]', className)} strokeWidth={1.6} aria-hidden />;
}

export const kindLabel = (k: PlanKind) => (k === 'diet' ? 'Meal plan' : 'Workout');

/** "4 × 8 · 60 kg · rest 90 s" or "oats, banana · 450 kcal · 20 g protein". */
export function itemMeta(item: PlanItem): string {
  const bits: string[] = [];
  if (item.sets && item.reps) bits.push(`${item.sets} × ${item.reps}`);
  else if (item.sets) bits.push(`${item.sets} sets`);
  else if (item.reps) bits.push(`${item.reps} reps`);
  if (item.load) bits.push(item.load);
  if (item.duration) bits.push(item.duration);
  if (item.foods.length) bits.push(item.foods.join(', '));
  if (item.kcal !== null) bits.push(`${item.kcal} kcal`);
  if (item.protein !== null) bits.push(`${item.protein} g protein`);
  if (item.restSec) bits.push(`rest ${item.restSec >= 60 && item.restSec % 60 === 0 ? `${item.restSec / 60} min` : `${item.restSec} s`}`);
  return bits.join(' · ');
}

const unitOf = (item: PlanItem) => (/lb/i.test(item.load ?? '') ? 'lb' : 'kg');
const isExercise = (plan: Plan, item: PlanItem) => plan.kind === 'workout' && (item.sets !== null || item.reps !== null || /\d\s*(kg|lb)/i.test(item.load ?? ''));

// ---------------------------------------------------------------- one item

export function PlanItemRow({ plan, item, date, readOnly = false }: { plan: Plan; item: PlanItem; date: IsoDate; readOnly?: boolean }) {
  const { data, today } = useApp();
  const toast = useToast();
  const log = data.planLogs.get(logId(plan.id, date, item.id));
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const done = log?.status === 'done';
  const skipped = log?.status === 'skipped';
  const toggle = useAction(async () => {
    const r = await toggleItem(plan.id, date, item.id, today);
    if (!r.done && r.prev && (r.prev.sets.length || r.prev.note)) {
      toast.show('Unticked. Your logged sets were removed.', { tone: 'info', action: { label: 'Undo', run: () => void putLog(r.prev!) } });
    }
    return r;
  });
  const meta = itemMeta(item);
  const summary = done && log.sets.length ? `${log.sets.length} set${log.sets.length === 1 ? '' : 's'} logged${volume(log.sets) ? ` · ${Math.round(volume(log.sets))} ${unitOf(item)} total` : ''}` : skipped ? `Skipped${log.reason ? ` · ${SKIP_LABEL[log.reason]}` : ''}` : null;

  return (
    <li className="py-0.5">
      <div className="flex min-h-[52px] items-center gap-3">
        <button
          type="button"
          disabled={readOnly || toggle.busy}
          onClick={() => void toggle.run()}
          aria-label={done ? `Untick ${item.title}` : `Tick off ${item.title}`}
          aria-pressed={done}
          className={clsx(
            'flex size-[26px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors disabled:cursor-not-allowed',
            done ? 'border-slate bg-slate text-white dark:text-[#14181c]' : skipped ? 'border-line-strong bg-surface-2 text-ink-3' : 'border-line-strong hover:border-slate',
          )}
        >
          {done && <Check className="animate-check size-3.5" strokeWidth={3} />}
          {skipped && <Minus className="size-3.5" />}
        </button>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={panelId} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left">
          <span className="min-w-0 flex-1">
            <span className={clsx('strike block w-fit max-w-full truncate text-[14.5px]', (done || skipped) && 'text-ink-2')} data-done={done}>
              {item.title}
            </span>
            {(summary || meta) && <span className="block truncate text-[12px] text-ink-3">{summary ?? meta}</span>}
          </span>
          {item.time && <span className="tnum shrink-0 text-[12px] text-ink-3">{formatTime(item.time)}</span>}
          <ChevronDown className={clsx('size-4 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>
      {open && (
        <div id={panelId} className="mb-2 ml-[38px] space-y-3 rounded-lg bg-surface-2 p-3 text-[13.5px]">
          {meta && summary && <p className="text-ink-2">{meta}</p>}
          {item.detail && <p className="whitespace-pre-line text-ink-2">{item.detail}</p>}
          {item.foods.length > 1 && (
            <ul className="flex flex-wrap gap-1.5">
              {item.foods.map((f, i) => (
                <li key={i} className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[12.5px]">
                  {f}
                </li>
              ))}
            </ul>
          )}
          {isExercise(plan, item) && !readOnly && <SetLogger plan={plan} item={item} date={date} onSaved={() => setOpen(false)} />}
          {item.restSec ? <RestTimer seconds={item.restSec} /> : isExercise(plan, item) && !readOnly ? <RestTimer seconds={90} /> : null}
          {!readOnly && <SkipControls plan={plan} item={item} date={date} skipped={skipped} hasLog={!!log} />}
        </div>
      )}
    </li>
  );
}

function SkipControls({ plan, item, date, skipped, hasLog }: { plan: Plan; item: PlanItem; date: IsoDate; skipped: boolean; hasLog: boolean }) {
  const skip = useAction((r: SkipReason) => skipItem(plan.id, date, item.id, r), { success: 'Skipped. Rest and illness never count against you.' });
  const clear = useAction(() => clearItem(plan.id, date, item.id), { success: 'Cleared' });
  return (
    <div>
      <p className="mb-1.5 text-[12px] text-ink-3">{skipped ? 'Skipped. Change the reason or clear it:' : 'Not doing this one today?'}</p>
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(SKIP_LABEL) as SkipReason[]).map((r) => (
          <button key={r} type="button" onClick={() => void skip.run(r)} className="rounded-full border border-line bg-surface px-2.5 py-1 text-[12.5px] text-ink-2 hover:border-line-strong hover:text-ink">
            {SKIP_LABEL[r]}
          </button>
        ))}
        {hasLog && (
          <button type="button" onClick={() => void clear.run()} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] text-ink-3 hover:text-ink">
            <RotateCcw className="size-3" /> Clear
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- set logger

function NumberBox({ value, onChange, label, step, unit }: { value: number | null; onChange: (v: number | null) => void; label: string; step: number; unit?: string }) {
  return (
    <div className="flex items-center rounded-lg border border-line bg-surface">
      <button type="button" aria-label={`Less ${label}`} className="flex size-9 items-center justify-center text-ink-3 hover:text-ink" onClick={() => onChange(Math.max(0, Math.round(((value ?? 0) - step) * 10) / 10))}>
        <Minus className="size-3.5" />
      </button>
      <input
        aria-label={label}
        inputMode="decimal"
        className="tnum w-12 bg-transparent text-center text-[15px] outline-none"
        value={value ?? ''}
        placeholder="–"
        onChange={(e) => {
          const v = e.target.value.replace(',', '.');
          onChange(v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : value);
        }}
      />
      {unit && <span className="pr-1 text-[11px] text-ink-3">{unit}</span>}
      <button type="button" aria-label={`More ${label}`} className="flex size-9 items-center justify-center text-ink-3 hover:text-ink" onClick={() => onChange(Math.round(((value ?? 0) + step) * 10) / 10)}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

function SetLogger({ plan, item, date, onSaved }: { plan: Plan; item: PlanItem; date: IsoDate; onSaved: () => void }) {
  const { data, today } = useApp();
  const existing = data.planLogs.get(logId(plan.id, date, item.id));
  const logs = useMemo(() => [...data.planLogs.values()], [data.planLogs]);
  const last = useMemo(() => lastSets(plan, logs, item, date), [plan, logs, item, date]);
  const [sets, setSets] = useState<LoggedSet[]>(() => (existing?.sets.length ? existing.sets.map((s) => ({ ...s })) : suggestedSets(item, last)));
  const [note, setNote] = useState(existing?.note ?? '');
  const unit = unitOf(item);
  const save = useAction(async () => (await logSets(plan.id, date, item.id, sets, note, today), true), { success: 'Logged' });
  const step = unit === 'lb' ? 5 : 2.5;
  const update = (i: number, patch: Partial<LoggedSet>) => setSets((cur) => cur.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  return (
    <div className="space-y-2">
      {last && (
        <p className="text-[12px] text-ink-3">
          Last time ({formatDate(last.date, 'dm')}): {last.sets.map((s) => `${s.reps ?? '–'}${s.load ? ` × ${s.load}` : ''}`).join(', ')}
        </p>
      )}
      <ol className="space-y-1.5">
        {sets.map((s, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <span className="tnum w-10 text-[12px] text-ink-3">Set {i + 1}</span>
            <NumberBox label={`Set ${i + 1} reps`} value={s.reps} onChange={(v) => update(i, { reps: v })} step={1} unit="reps" />
            <NumberBox label={`Set ${i + 1} weight`} value={s.load} onChange={(v) => update(i, { load: v })} step={step} unit={unit} />
            <button type="button" aria-label={`Remove set ${i + 1}`} className="p-1.5 text-ink-3 hover:text-ink" onClick={() => setSets((cur) => cur.filter((_, j) => j !== i))}>
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => setSets((cur) => [...cur, { ...(cur[cur.length - 1] ?? { reps: null, load: null }) }].slice(0, 50))}>
          Add set
        </Button>
        {last && (
          <Button size="sm" variant="ghost" onClick={() => setSets(last.sets.map((x) => ({ ...x })))}>
            Same as last time
          </Button>
        )}
      </div>
      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note (optional): how it felt, form cues…" aria-label="Note" />
      <Button
        variant="success"
        size="sm"
        busy={save.busy}
        icon={<Check className="size-3.5" />}
        onClick={() =>
          void save.run().then((r) => {
            if (r !== undefined) onSaved();
          })
        }
      >
        Save sets and tick off
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- rest timer

export function RestTimer({ seconds }: { seconds: number }) {
  const [length, setLength] = useState(seconds);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt && !fired.current) {
        fired.current = true;
        try {
          navigator.vibrate?.([200, 100, 200]);
        } catch {
          /* not supported */
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  const left = endsAt === null ? length : Math.max(0, Math.ceil((endsAt - now) / 1000));
  const finished = endsAt !== null && left === 0;
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Timer className="size-4 text-ink-3" aria-hidden />
      <span className={clsx('tnum text-[15px]', finished && 'font-semibold text-slate')} aria-live={finished ? 'assertive' : 'off'}>
        {finished ? 'Rest done, next set' : `Rest ${mm}`}
      </span>
      {endsAt === null || finished ? (
        <Button
          size="sm"
          variant="ghost"
          icon={<Play className="size-3.5" />}
          onClick={() => {
            fired.current = false;
            const t = Date.now();
            setNow(t);
            setEndsAt(t + length * 1000);
          }}
        >
          {finished ? 'Again' : 'Start'}
        </Button>
      ) : (
        <Button size="sm" variant="ghost" icon={<Pause className="size-3.5" />} onClick={() => setEndsAt(null)}>
          Stop
        </Button>
      )}
      {endsAt === null &&
        [60, 90, 120, 180].map((s) => (
          <button key={s} type="button" onClick={() => setLength(s)} className={clsx('rounded-full px-2 py-0.5 text-[12px]', s === length ? 'bg-surface text-ink' : 'text-ink-3 hover:text-ink')}>
            {s < 120 ? `${s}s` : `${s / 60}m`}
          </button>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------- water

export function WaterTracker({ plan, date, readOnly }: { plan: Plan; date: IsoDate; readOnly?: boolean }) {
  const { data, today } = useApp();
  const goal = plan.waterGoal ?? 0;
  const n = data.planLogs.get(logId(plan.id, date, WATER))?.value ?? 0;
  const set = useAction((v: number) => setWater(plan.id, date, v, today));
  if (!goal) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line py-2.5">
      <span className="text-[13px] text-ink-2">
        Water <span className="tnum">{n}</span>/{goal}
      </span>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Glasses of water">
        {Array.from({ length: Math.max(goal, n) }, (_, i) => (
          <button
            key={i}
            type="button"
            disabled={readOnly}
            aria-label={`${i + 1} glass${i ? 'es' : ''}`}
            aria-pressed={i < n}
            onClick={() => void set.run(i + 1 === n ? i : i + 1)}
            className={clsx('flex size-7 items-center justify-center rounded-md border transition-colors', i < n ? 'border-info bg-info-soft text-info' : 'border-line text-ink-3 hover:border-line-strong')}
          >
            <CupSoda className="size-3.5" strokeWidth={1.7} />
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- a plan's day

export function PlanDayCard({ plan, date, compact = false, heading }: { plan: Plan; date: IsoDate; compact?: boolean; heading?: ReactNode }) {
  const { data, today } = useApp();
  const day = dayFor(plan, date);
  const [skipping, setSkipping] = useState(false);
  const future = date > today;
  const items = day && !day.rest ? day.items : [];
  const r = dayResult(plan, data.planLogs, date);
  const allDone = r.planned > 0 && r.done + r.skipped >= r.planned;
  const doneAll = useAction(
    () =>
      completeDay(
        plan.id,
        date,
        items.map((i) => i.id),
        today,
      ),
    { success: 'All ticked off' },
  );
  const skipAll = useAction(
    (reason: SkipReason) =>
      skipDay(
        plan.id,
        date,
        items.map((i) => i.id),
        reason,
      ),
    { success: 'Day skipped. Rest and illness never count against you.' },
  );
  const totals = plan.kind === 'diet' ? dayTotals(items) : null;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {heading ?? (
            <Link to={`/plans/${plan.id}`} className="flex items-center gap-2 font-display text-[17px] hover:underline">
              <KindIcon kind={plan.kind} className="text-ink-3" />
              <span className="truncate">{plan.name}</span>
            </Link>
          )}
          <p className="mt-0.5 text-[12.5px] text-ink-3">
            {day ? (day.rest && !/rest/i.test(dayTitle(plan, day)) ? `${dayTitle(plan, day)} · rest day` : dayTitle(plan, day)) : 'Nothing planned'}
            {totals?.kcal ? ` · ${totals.kcal} kcal` : ''}
            {totals?.protein ? ` · ${totals.protein} g protein` : ''}
          </p>
        </div>
        {r.planned > 0 && (
          <p className="tnum shrink-0 text-[13px] text-ink-3" aria-label={`${r.done} of ${r.planned} done`}>
            {r.done}/{r.planned}
          </p>
        )}
      </div>
      {items.length > 0 ? (
        <ul className="mt-1 divide-y divide-line">
          {items.map((it) => (
            <PlanItemRow key={it.id} plan={plan} item={it} date={date} readOnly={future} />
          ))}
        </ul>
      ) : (
        !compact && <p className="mt-2 text-[13.5px] text-ink-2">{day?.rest ? 'Rest day. Recovery is part of the plan.' : 'Nothing on the plan for this day.'}</p>
      )}
      {plan.kind === 'diet' && day && !day.rest && <WaterTracker plan={plan} date={date} readOnly={future} />}
      {items.length > 1 && !future && !allDone && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
          <Button size="sm" variant="ghost" icon={<Check className="size-3.5" />} busy={doneAll.busy} onClick={() => void doneAll.run()}>
            Tick all
          </Button>
          {!skipping ? (
            <Button size="sm" variant="ghost" onClick={() => setSkipping(true)}>
              Skip the day…
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(SKIP_LABEL) as SkipReason[]).map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => {
                    setSkipping(false);
                    void skipAll.run(reason);
                  }}
                  className="rounded-full border border-line bg-surface px-2.5 py-1 text-[12.5px] text-ink-2 hover:text-ink"
                >
                  {SKIP_LABEL[reason]}
                </button>
              ))}
              <button type="button" aria-label="Cancel" className="p-1 text-ink-3" onClick={() => setSkipping(false)}>
                <X className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Today's items from every active plan, for the Today screen. */
export function TodayPlans({ date }: { date: IsoDate }) {
  const { data } = useApp();
  const plans = data.plans.filter((p) => p.active && dayFor(p, date) && !dayFor(p, date)!.rest && dayFor(p, date)!.items.length);
  const resting = data.plans.filter((p) => p.active && !plans.includes(p));
  if (!data.plans.length) return null;
  return (
    <section className="mt-8" aria-labelledby="plans-today">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="plans-today" className="font-display text-[19px]">
          Your plans
        </h2>
        <Link to="/plans" className="text-[13px] text-ink-2 hover:text-ink">
          All plans
        </Link>
      </div>
      {plans.length ? (
        <div className="space-y-3">
          {plans.map((p) => (
            <div key={p.id} className="rounded-xl border border-line bg-surface px-4 pb-2 pt-3.5 shadow-card md:px-5">
              <PlanDayCard plan={p} date={date} compact />
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[13.5px] text-ink-2">Nothing from your plans today. Enjoy the rest.</p>
      )}
      {plans.length > 0 && resting.length > 0 && (
        <p className="mt-2 text-[12.5px] text-ink-3">
          Rest day: {resting.map((p) => p.name).join(', ')}
        </p>
      )}
    </section>
  );
}
