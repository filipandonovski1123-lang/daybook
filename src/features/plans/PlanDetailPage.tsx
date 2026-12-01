import clsx from 'clsx';
import { ArrowLeft, Bell, CalendarPlus, ChevronLeft, ChevronRight, Copy, Download, Pause, Pencil, Play, Share2, Trash2, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { Badge, Button, Checkbox, ConfirmDialog, Field, Input, PageHeader, Segmented, Select, Stat, Switch } from '../../components/ui';
import { PLAN_SAFETY } from '../../data/planTemplates';
import { alignCycle, deletePlan, duplicatePlan, resetShopping, restorePlan, toggleShopping, updatePlan } from '../../db/planActions';
import { addDays, diffDays, formatDate, formatInstant, formatTime, weekStart } from '../../domain/dates';
import { buildPlanIcs, complete, dayFor, dayTitle, exportPlan, history, planStats, planToText, records, scheduleLabel, shoppingList, upcomingPlanNotices, WEEK_ORDER, type Plan, type PlanNotify } from '../../domain/plans';
import type { IsoDate, LocalTime } from '../../domain/types';
import { downloadText } from '../../lib/download';
import { notificationSupport, requestPermission } from '../../lib/notifications';
import { useAction, useApp } from '../../lib/appData';
import { useToast } from '../../lib/toast';
import { itemMeta, kindLabel, PlanDayCard } from './shared';

type Tab = 'day' | 'week' | 'progress' | 'extra' | 'reminders';

const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}%`);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'plan';

export function PlanDetailPage() {
  const { id } = useParams();
  const { data } = useApp();
  const plan = data.plans.find((p) => p.id === id);
  if (!plan) return <Navigate to="/plans" replace />;
  return <PlanDetail key={plan.id} plan={plan} />;
}

function PlanDetail({ plan }: { plan: Plan }) {
  const { data, today } = useApp();
  const navigate = useNavigate();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('day');
  const [date, setDate] = useState<IsoDate>(today);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useAction(async () => {
    const logs = [...data.planLogs.values()].filter((l) => l.planId === plan.id);
    await deletePlan(plan.id);
    return logs;
  });
  const dup = useAction(() => duplicatePlan(plan.id), { success: 'Copy made' });
  const pause = useAction(() => updatePlan(plan.id, { active: !plan.active }), { success: plan.active ? 'Paused. No reminders until you resume.' : 'Resumed' });

  const share = async () => {
    const text = planToText(plan);
    try {
      if (navigator.share) await navigator.share({ title: plan.name, text });
      else {
        await navigator.clipboard.writeText(text);
        toast.show('Plan copied as text. Paste it anywhere, or into Daybook on another device.');
      }
    } catch {
      /* cancelled */
    }
  };

  return (
    <div>
      <Link to="/plans" className="mb-3 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Plans
      </Link>
      <PageHeader
        title={plan.name}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            {kindLabel(plan.kind)} · {scheduleLabel(plan)} · since {formatDate(plan.startDate, 'dm')}
            {!plan.active && <Badge>Paused</Badge>}
          </span>
        }
        action={
          <Link to={`/plans/${plan.id}/edit`}>
            <Button icon={<Pencil className="size-3.5" />}>Edit</Button>
          </Link>
        }
      />

      <div className="-mx-5 overflow-x-auto px-5 pb-1 [&_button]:whitespace-nowrap">
        <Segmented<Tab>
          label="Plan view"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'day', label: 'Day' },
            { value: 'week', label: 'All days' },
            { value: 'progress', label: 'Progress' },
            { value: 'extra', label: plan.kind === 'diet' ? 'Shopping' : 'Records' },
            { value: 'reminders', label: 'Reminders' },
          ]}
        />
      </div>

      <div className="mt-5">
        {tab === 'day' && (
          <div className="rounded-xl border border-line bg-surface px-4 pb-2 pt-3.5 shadow-card md:px-5">
            <PlanDayCard
              plan={plan}
              date={date}
              heading={
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))} className="-ml-1.5 rounded p-1.5 text-ink-2 hover:text-ink">
                    <ChevronLeft className="size-[18px]" strokeWidth={1.6} />
                  </button>
                  <h2 className="font-display text-[19px]">{date === today ? 'Today' : formatDate(date, 'short')}</h2>
                  <button type="button" aria-label="Next day" onClick={() => setDate(addDays(date, 1))} className="rounded p-1.5 text-ink-2 hover:text-ink">
                    <ChevronRight className="size-[18px]" strokeWidth={1.6} />
                  </button>
                  {date !== today && (
                    <button type="button" className="ml-1 text-xs text-slate hover:underline" onClick={() => setDate(today)}>
                      Today
                    </button>
                  )}
                </div>
              }
            />
            {!plan.active && <p className="border-t border-line py-2.5 text-[13px] text-ink-3">This plan is paused, so nothing is scheduled. Resume it below.</p>}
          </div>
        )}
        {tab === 'week' && <WholePlan plan={plan} />}
        {tab === 'progress' && <Progress plan={plan} />}
        {tab === 'extra' && (plan.kind === 'diet' ? <Shopping plan={plan} /> : <Records plan={plan} />)}
        {tab === 'reminders' && <Reminders plan={plan} />}
      </div>

      {plan.notes.trim() && (
        <section className="mt-8">
          <h2 className="eyebrow mb-1.5">Notes</h2>
          <p className="whitespace-pre-line text-[14px] leading-relaxed text-ink-2">{plan.notes}</p>
        </section>
      )}

      <div className="mt-10 flex flex-wrap gap-2 border-t border-line pt-4">
        <Button size="sm" variant="ghost" icon={plan.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />} busy={pause.busy} onClick={() => void pause.run()}>
          {plan.active ? 'Pause plan' : 'Resume plan'}
        </Button>
        <Button size="sm" variant="ghost" icon={<Share2 className="size-3.5" />} onClick={() => void share()}>
          Share as text
        </Button>
        <Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={() => downloadText(`${slug(plan.name)}.json`, JSON.stringify(exportPlan(plan), null, 2), 'application/json')}>
          Export file
        </Button>
        <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} busy={dup.busy} onClick={() => void dup.run().then((id) => id && navigate(`/plans/${id}`))}>
          Duplicate
        </Button>
        <Button size="sm" variant="ghost" className="text-danger" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmDelete(true)}>
          Delete
        </Button>
      </div>
      <p className="mt-4 text-[12px] leading-relaxed text-ink-3">{PLAN_SAFETY}</p>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        tone="danger"
        title="Delete this plan?"
        confirmLabel="Delete"
        busy={del.busy}
        onConfirm={() =>
          void del.run().then((logs) => {
            if (!logs) return;
            setConfirmDelete(false);
            navigate('/plans');
            const copy = structuredClone(plan);
            toast.show('Plan deleted', { tone: 'info', duration: 8000, action: { label: 'Undo', run: () => void restorePlan(copy, logs) } });
          })
        }
      >
        “{plan.name}” and everything ticked off in it will be deleted from this device. You can undo for a few seconds.
      </ConfirmDialog>
    </div>
  );
}

// ---------------------------------------------------------------- whole plan

function WholePlan({ plan }: { plan: Plan }) {
  const { today } = useApp();
  const current = dayFor(plan, today);
  const align = useAction((i: number) => alignCycle(plan.id, i, today), { success: 'Updated' });
  const days = plan.schedule === 'weekly' ? WEEK_ORDER.map((w) => plan.days.find((d) => d.weekday === w) ?? null).map((d, i) => ({ d, w: WEEK_ORDER[i]! })) : plan.days.map((d) => ({ d, w: null }));
  const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (
    <div className="space-y-3">
      {plan.schedule === 'cycle' && (
        <Field label="Which day are you on today?" htmlFor="today-day" hint="Moves the whole cycle so this is today. Past ticks stay where they are.">
          <Select id="today-day" value={plan.days.findIndex((d) => d.id === current?.id)} onChange={(e) => void align.run(Number(e.target.value))}>
            {plan.days.map((d, i) => (
              <option key={d.id} value={i}>
                {d.label || `Day ${i + 1}`}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {days.map(({ d, w }, i) => (
          <li key={d?.id ?? `w${w}`} className={clsx('px-4 py-3 md:px-5', d && current?.id === d.id && 'bg-surface-2')}>
            <p className="flex items-center gap-2 text-[14px] font-medium">
              {d ? dayTitle(plan, d) : weekdays[w!]}
              {d && current?.id === d.id && <Badge tone="accent">Today</Badge>}
              {(!d || d.rest) && <span className="text-[12.5px] font-normal text-ink-3">Rest</span>}
            </p>
            {d && !d.rest && d.items.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {d.items.map((it) => (
                  <li key={it.id} className="flex gap-3 text-[13px]">
                    <span className="tnum w-16 shrink-0 text-ink-3">{it.time ? formatTime(it.time) : ''}</span>
                    <span className="min-w-0">
                      {it.title}
                      {itemMeta(it) && <span className="text-ink-3"> · {itemMeta(it)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {i === 0 && !plan.days.length && <p className="text-[13px] text-ink-3">No days yet.</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- progress

function Progress({ plan }: { plan: Plan }) {
  const { data, today } = useApp();
  const s = planStats(plan, data.planLogs, today);
  // 12 weeks, Monday-first columns.
  const end = addDays(weekStart(today), 6);
  const cells = history(plan, data.planLogs, end, 84);
  const sinceStart = diffDays(plan.startDate, today);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Last 7 days" value={pct(s.week)} sub="of planned items done" />
        <Stat label="Last 30 days" value={pct(s.month)} />
        <Stat label="Current streak" value={`${s.streak} day${s.streak === 1 ? '' : 's'}`} sub="rest days don’t break it" />
        <Stat label="Best streak" value={`${s.best} day${s.best === 1 ? '' : 's'}`} />
        <Stat label={plan.kind === 'diet' ? 'Days followed' : 'Sessions'} value={s.sessions} />
        <Stat label="Items ticked" value={s.doneItems} />
      </div>
      <div className="rounded-xl border border-line bg-surface p-4 shadow-card md:p-5">
        <p className="mb-3 text-[13px] text-ink-2">Last 12 weeks</p>
        <div className="grid w-fit grid-flow-col grid-rows-7 gap-[3px] [grid-template-columns:repeat(12,14px)] sm:gap-1 sm:[grid-template-columns:repeat(12,18px)]" role="img" aria-label="Daily completion over the last 12 weeks">
          {cells.map((c) => {
            const future = c.date > today;
            const before = c.date < plan.startDate;
            const level = c.planned ? (complete(c) ? (c.skipped === c.planned ? 'skip' : 'full') : c.done ? 'part' : c.date < today ? 'miss' : 'open') : 'none';
            return (
              <span
                key={c.date}
                title={`${formatDate(c.date, 'short')}: ${c.planned ? `${c.done}/${c.planned}${c.skipped ? `, ${c.skipped} skipped` : ''}` : 'nothing planned'}`}
                className={clsx(
                  'aspect-square rounded-[3px]',
                  future ? 'bg-transparent' : before ? 'bg-surface-2/50' : level === 'full' ? 'bg-slate' : level === 'part' ? 'bg-slate/45' : level === 'skip' ? 'bg-line-strong' : level === 'miss' ? 'border border-line-strong' : level === 'open' ? 'border border-slate' : 'bg-surface-2',
                  c.date === today && 'ring-1 ring-ink',
                )}
              />
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-3">
          <Legend className="bg-slate">All done</Legend>
          <Legend className="bg-slate/45">Some done</Legend>
          <Legend className="bg-line-strong">Skipped for a reason</Legend>
          <Legend className="border border-line-strong">Missed</Legend>
          <Legend className="bg-surface-2">Rest</Legend>
        </div>
        {sinceStart < 7 && <p className="mt-3 text-[12.5px] text-ink-3">Started {sinceStart <= 0 ? 'today' : `${sinceStart} day${sinceStart === 1 ? '' : 's'} ago`}: the picture fills in as you go.</p>}
      </div>
    </div>
  );
}

function Legend({ className, children }: { className: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={clsx('size-2.5 rounded-[2px]', className)} aria-hidden />
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- shopping & records

function Shopping({ plan }: { plan: Plan }) {
  const { today } = useApp();
  const toast = useToast();
  const [week, setWeek] = useState<'this' | 'next'>('this');
  const date = week === 'this' ? today : addDays(today, 7);
  const list = useMemo(() => shoppingList(plan, date), [plan, date]);
  const ticks = plan.shopping.week === weekStart(today) && week === 'this' ? new Set(plan.shopping.done) : new Set<string>();
  const toggle = useAction((key: string) => toggleShopping(plan.id, key, today));
  const reset = useAction(() => resetShopping(plan.id, today), { success: 'Cleared' });
  const copy = () => {
    const text = list.filter((x) => !ticks.has(x.key)).map((x) => `- ${x.name}${x.count > 1 ? ` (×${x.count})` : ''}`).join('\n');
    void navigator.clipboard
      ?.writeText(`Shopping list: ${plan.name}\n${text}\n`)
      .then(() => toast.show('List copied'))
      .catch(() => toast.show('Couldn’t copy.', { tone: 'error' }));
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented<'this' | 'next'>
          size="sm"
          label="Week"
          value={week}
          onChange={setWeek}
          options={[
            { value: 'this', label: 'This week' },
            { value: 'next', label: 'Next week' },
          ]}
        />
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={copy} disabled={!list.length}>
            Copy list
          </Button>
          {week === 'this' && ticks.size > 0 && (
            <Button size="sm" variant="ghost" onClick={() => void reset.run()}>
              Untick all
            </Button>
          )}
        </div>
      </div>
      {list.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4">
          {list.map((x) => (
            <li key={x.key} className="py-2.5">
              {week === 'this' ? (
                <Checkbox
                  checked={ticks.has(x.key)}
                  onChange={() => void toggle.run(x.key)}
                  label={
                    <span className={clsx(ticks.has(x.key) && 'text-ink-3 line-through')}>
                      {x.name}
                      {x.count > 1 && <span className="text-ink-3"> ×{x.count}</span>}
                    </span>
                  }
                />
              ) : (
                <span className="text-[14px]">
                  {x.name}
                  {x.count > 1 && <span className="text-ink-3"> ×{x.count}</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[13.5px] text-ink-2">No foods listed for this week. Meals written like “Lunch: chicken, rice, salad” fill this list automatically.</p>
      )}
      <p className="mt-2 text-[12px] text-ink-3">“×3” means three meals use it this week. Ticks reset each Monday.</p>
    </div>
  );
}

function Records({ plan }: { plan: Plan }) {
  const { data } = useApp();
  const logs = useMemo(() => [...data.planLogs.values()], [data.planLogs]);
  const rows = useMemo(() => records(plan, logs), [plan, logs]);
  if (!rows.length)
    return (
      <p className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[13.5px] text-ink-2">
        <Trophy className="mr-1.5 inline size-4 text-ink-3" aria-hidden />
        Log sets on an exercise (tap it on the Day tab) and your best lifts and estimated one-rep maxes show up here.
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left text-[13.5px]">
        <thead className="border-b border-line text-[12px] text-ink-3">
          <tr>
            <th className="px-4 py-2.5 font-medium">Exercise</th>
            <th className="px-3 py-2.5 font-medium">Best weight</th>
            <th className="px-3 py-2.5 font-medium" title="Estimated one-rep max (Epley), from sets of 12 reps or fewer">
              Est. 1RM
            </th>
            <th className="px-3 py-2.5 font-medium">Most reps</th>
            <th className="px-3 py-2.5 font-medium">Sessions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="px-4 py-2.5">
                {r.title}
                {r.lastDate && <span className="block text-[11.5px] text-ink-3">last {formatDate(r.lastDate, 'dm')}</span>}
              </td>
              <td className="tnum px-3 py-2.5">{r.bestLoad === null ? '–' : `${r.bestLoad} ${r.unit}`}</td>
              <td className="tnum px-3 py-2.5">{r.bestE1rm === null ? '–' : `${r.bestE1rm} ${r.unit}`}</td>
              <td className="tnum px-3 py-2.5">{r.bestReps ?? '–'}</td>
              <td className="tnum px-3 py-2.5">{r.sessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- reminders

function Reminders({ plan }: { plan: Plan }) {
  const { data, today, now } = useApp();
  const toast = useToast();
  const [perm, setPerm] = useState(() => notificationSupport().permission);
  const save = useAction((n: PlanNotify) => updatePlan(plan.id, { notify: n }));
  const set = (patch: Partial<PlanNotify>) => void save.run({ ...plan.notify, ...patch });
  const timed = plan.days.flatMap((d) => d.items).filter((i) => i.time).length;
  const upcoming = upcomingPlanNotices(plan, data.settings.timezone, now, 7).slice(0, 6);
  const tz = data.settings.timezone;

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-card md:p-5">
        {perm !== 'granted' && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2 p-3 text-[13px]">
            <Bell className="size-4 text-slate" aria-hidden />
            <span className="min-w-0 flex-1 text-ink-2">
              {perm === 'denied' ? 'Notifications are blocked for Daybook in your browser settings. Until you allow them there, reminders show inside the app only.' : perm === 'unsupported' ? 'This browser can’t show notifications. Reminders show inside the app, or use the calendar file below.' : 'Allow notifications so reminders can pop up on this device.'}
            </span>
            {perm === 'default' && (
              <Button size="sm" variant="primary" onClick={() => void requestPermission().then(setPerm)}>
                Allow
              </Button>
            )}
          </div>
        )}
        <Switch checked={plan.notify.items} onChange={(v) => set({ items: v })} label="Remind me for each timed item" description={timed ? `${timed} item${timed === 1 ? '' : 's'} have a time. Ticked-off items don’t remind you.` : 'No items have a time yet. Add times in Edit.'} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="How early" htmlFor="lead">
            <Select id="lead" value={plan.notify.leadMin} onChange={(e) => set({ leadMin: Number(e.target.value) })} disabled={!plan.notify.items}>
              {[0, 5, 10, 15, 30, 45, 60].map((m) => (
                <option key={m} value={m}>
                  {m ? `${m} minutes before` : 'At the time'}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Day summary" htmlFor="summary" hint="One reminder with the day’s plan.">
            <div className="flex gap-2">
              <Input id="summary" type="time" value={plan.notify.summaryAt ?? ''} onChange={(e) => set({ summaryAt: (e.target.value || null) as LocalTime | null })} />
              {plan.notify.summaryAt && (
                <Button variant="ghost" onClick={() => set({ summaryAt: null })}>
                  Off
                </Button>
              )}
            </div>
          </Field>
        </div>
        <Switch
          checked={plan.notify.showNames}
          onChange={(v) => set({ showNames: v })}
          label="Show meal and exercise names in notifications"
          description="Off by default, so a lock screen only says a reminder is due. Turn on if you’re happy for them to be seen."
        />
        <Field label="Delivery" htmlFor="delivery">
          <Select id="delivery" value={plan.notify.delivery} onChange={(e) => set({ delivery: e.target.value as PlanNotify['delivery'] })}>
            <option value="system">Phone or computer notification</option>
            <option value="in-app">Only inside Daybook</option>
          </Select>
        </Field>
        <p className="text-[12px] leading-relaxed text-ink-3">
          Web apps can only notify while Daybook is open or running in the background (installed to your home screen works best). Quiet hours from Settings apply. For reminders that arrive even when it’s fully closed, add the calendar file.
        </p>
        <Button
          icon={<CalendarPlus className="size-4" />}
          onClick={() => {
            const { ics, events } = buildPlanIcs([plan], tz, today, 28);
            if (!events) {
              toast.show('Nothing to add: give some items a time or set a day summary first.', { tone: 'info' });
              return;
            }
            downloadText(`${slug(plan.name)}-reminders.ics`, ics, 'text/calendar');
            toast.show(`Calendar file with ${events} reminders for the next 4 weeks downloaded. Open it to add them.`, { tone: 'info' });
          }}
        >
          Add 4 weeks to my calendar
        </Button>
      </div>
      {upcoming.length > 0 && plan.active && (
        <div>
          <h3 className="eyebrow mb-2">Coming up</h3>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4 text-[13.5px]">
            {upcoming.map((u, i) => (
              <li key={i} className="flex justify-between gap-3 py-2.5">
                <span className="truncate">{u.label}</span>
                <span className="tnum shrink-0 text-ink-3">{formatInstant(u.at, tz)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
