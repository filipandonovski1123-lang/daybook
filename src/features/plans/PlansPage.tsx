import clsx from 'clsx';
import { ChevronLeft, ChevronRight, ChevronRight as Chevron, Plus, Scale, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, EmptyState, Input, PageHeader, Segmented } from '../../components/ui';
import { PLAN_TEMPLATES } from '../../data/planTemplates';
import { createPlan, deleteBody, logBody } from '../../db/planActions';
import { addDays, formatDate } from '../../domain/dates';
import { parsePlan } from '../../domain/planImport';
import { dayFor, planStats, scheduleLabel, type Plan } from '../../domain/plans';
import type { IsoDate } from '../../domain/types';
import { useAction, useApp } from '../../lib/appData';
import { KindIcon, kindLabel, PlanDayCard } from './shared';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);

export function PlansPage() {
  const { data, today } = useApp();
  const [date, setDate] = useState<IsoDate>(today);
  const plans = data.plans;
  const active = plans.filter((p) => p.active);
  const showing = active.filter((p) => dayFor(p, date));

  return (
    <div>
      <PageHeader
        title="Plans"
        subtitle="Your workouts and meal plans, ticked off day by day."
        action={
          <Link to="/plans/new">
            <Button variant="primary" icon={<Plus className="size-4" />}>
              Add a plan
            </Button>
          </Link>
        }
      />

      {!plans.length ? (
        <Starter />
      ) : (
        <>
          <section aria-labelledby="day-title">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="day-title" className="font-display text-[19px]">
                {date === today ? 'Today' : formatDate(date, 'short')}
              </h2>
              <div className="flex items-center gap-1">
                {date !== today && (
                  <button type="button" className="mr-1 text-xs text-slate hover:underline" onClick={() => setDate(today)}>
                    Back to today
                  </button>
                )}
                <button type="button" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} className="rounded p-1.5 text-ink-2 hover:text-ink">
                  <ChevronLeft className="size-[18px]" strokeWidth={1.6} />
                </button>
                <button type="button" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} className="rounded p-1.5 text-ink-2 hover:text-ink">
                  <ChevronRight className="size-[18px]" strokeWidth={1.6} />
                </button>
              </div>
            </div>
            {showing.length ? (
              <div className="grid gap-3 lg:grid-cols-2">
                {showing.map((p) => (
                  <div key={p.id} className="rounded-xl border border-line bg-surface px-4 pb-2 pt-3.5 shadow-card md:px-5">
                    <PlanDayCard plan={p} date={date} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[13.5px] text-ink-2">{active.length ? 'Nothing planned on this day.' : 'All your plans are paused.'}</p>
            )}
          </section>

          <section aria-labelledby="list-title" className="mt-10">
            <h2 id="list-title" className="font-display mb-3 text-[19px]">
              Your plans
            </h2>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {plans.map((p) => (
                <PlanRow key={p.id} plan={p} />
              ))}
            </ul>
          </section>
        </>
      )}

      <BodyWeight />
    </div>
  );
}

function PlanRow({ plan }: { plan: Plan }) {
  const { data, today } = useApp();
  const s = planStats(plan, data.planLogs, today);
  return (
    <li>
      <Link to={`/plans/${plan.id}`} className={clsx('flex items-center gap-3 px-4 py-3.5', !plan.active && 'opacity-60')}>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-surface-2 text-ink-2">
          <KindIcon kind={plan.kind} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px]">{plan.name}</span>
          <span className="block text-[12.5px] text-ink-3">
            {kindLabel(plan.kind)} · {scheduleLabel(plan)}
            {plan.active ? ` · ${pct(s.week)} this week${s.streak ? ` · ${s.streak}-day streak` : ''}` : ''}
          </span>
        </span>
        {!plan.active && <Badge>Paused</Badge>}
        <Chevron className="size-4 text-ink-3" aria-hidden />
      </Link>
    </li>
  );
}

/** First visit: one tap to start a template, or go and import. */
function Starter() {
  const { today } = useApp();
  const navigate = useNavigate();
  const start = useAction(async (text: string) => createPlan(parsePlan(text), today));
  const picks = ['full-body-3', 'bodyweight-home', 'balanced-week', 'higher-protein'].map((id) => PLAN_TEMPLATES.find((t) => t.id === id)!);
  return (
    <div className="rounded-xl border border-line bg-surface shadow-card">
      <EmptyState
        icon={<KindIcon kind="workout" />}
        title="Bring in a workout or meal plan"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/plans/new">
              <Button variant="primary">Paste or upload a plan</Button>
            </Link>
            <Link to="/plans/new?from=template">
              <Button>Browse templates</Button>
            </Link>
          </div>
        }
      >
        Paste it from ChatGPT, a coach’s notes or a PDF (copy the text), or upload a spreadsheet saved as CSV. Daybook turns it into a daily checklist, reminds you at the right times, and tracks your streaks, sets and records.
      </EmptyState>
      <div className="border-t border-line px-4 py-4 md:px-5">
        <p className="eyebrow mb-2">Or start one now</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {picks.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                disabled={start.busy}
                onClick={() => void start.run(t.text).then((id) => id && navigate(`/plans/${id}`))}
                className="flex w-full items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-left hover:border-line-strong"
              >
                <KindIcon kind={t.kind} className="text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px]">{t.name}</span>
                  <span className="block text-[12px] text-ink-3">
                    {t.level} · {t.equipment}
                  </span>
                </span>
                <Plus className="size-4 text-ink-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- body weight

function BodyWeight() {
  const { data, today } = useApp();
  const logs = data.bodyLogs;
  const lastUnit = logs[logs.length - 1]?.unit ?? 'kg';
  const [unit, setUnit] = useState<'kg' | 'lb'>(lastUnit);
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(logs.length > 0);
  const save = useAction(async () => (await logBody(today, Number(value.replace(',', '.')), unit, today), true), { success: 'Saved' });
  const remove = useAction((d: IsoDate) => deleteBody(d), { success: 'Removed' });
  const recent = logs.slice(-60);
  const todayLog = logs.find((l) => l.date === today);
  const first = recent[0];
  const last = recent[recent.length - 1];
  const change = first && last && first !== last && first.unit === last.unit ? Math.round((last.weight - first.weight) * 10) / 10 : null;

  if (!open)
    return (
      <div className="mt-10 border-t border-line pt-4">
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 text-[13.5px] text-ink-2 hover:text-ink">
          <Scale className="size-4" strokeWidth={1.6} /> Track body weight too (optional, private)
        </button>
      </div>
    );

  return (
    <section aria-labelledby="body-title" className="mt-10">
      <h2 id="body-title" className="font-display mb-1 text-[19px]">
        Body weight
      </h2>
      <p className="mb-3 text-[12.5px] text-ink-3">Optional and private: never in notifications or summaries. Weekly averages matter more than any single day.</p>
      <div className="rounded-xl border border-line bg-surface p-4 shadow-card md:p-5">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save.run().then((r) => r !== undefined && setValue(''));
          }}
        >
          <label className="flex flex-col gap-1 text-[13px] text-ink-2">
            {todayLog ? `Today: ${todayLog.weight} ${todayLog.unit}. Update` : 'Today'}
            <Input inputMode="decimal" className="w-28" value={value} onChange={(e) => setValue(e.target.value)} placeholder={last ? String(last.weight) : '70.0'} aria-label="Weight" />
          </label>
          <Segmented<'kg' | 'lb'>
            size="sm"
            label="Unit"
            value={unit}
            onChange={setUnit}
            options={[
              { value: 'kg', label: 'kg' },
              { value: 'lb', label: 'lb' },
            ]}
          />
          <Button type="submit" variant="primary" size="md" busy={save.busy} disabled={!value.trim()}>
            Save
          </Button>
        </form>
        {recent.length > 1 && <Sparkline values={recent.map((l) => l.weight)} />}
        {change !== null && (
          <p className="mt-2 text-[12.5px] text-ink-3">
            {change === 0 ? 'No change' : `${change > 0 ? '+' : ''}${change} ${last!.unit}`} since {formatDate(first!.date, 'short')}
          </p>
        )}
        {recent.length > 0 && (
          <details className="mt-3 text-[13px]">
            <summary className="cursor-pointer text-ink-2">History ({logs.length})</summary>
            <ul className="mt-2 max-h-56 divide-y divide-line overflow-y-auto">
              {[...logs].reverse().map((l) => (
                <li key={l.id} className="flex items-center justify-between py-1.5">
                  <span className="text-ink-2">{formatDate(l.date, 'short')}</span>
                  <span className="tnum flex items-center gap-2">
                    {l.weight} {l.unit}
                    <button type="button" aria-label={`Delete ${l.date}`} className="p-1 text-ink-3 hover:text-ink" onClick={() => void remove.run(l.date)}>
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 300;
  const h = 56;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-4 h-14 w-full" preserveAspectRatio="none" role="img" aria-label={`Weight trend from ${values[0]} to ${values[values.length - 1]}`}>
      <polyline points={pts} fill="none" stroke="var(--slate)" strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
