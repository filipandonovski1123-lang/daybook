import clsx from 'clsx';
import { ArrowLeft, ClipboardPaste, Copy, FileUp, Info, Sparkles } from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Badge, Button, Field, Input, PageHeader, Segmented, Select, Textarea } from '../../components/ui';
import { PLAN_SAFETY, PLAN_TEMPLATES } from '../../data/planTemplates';
import { createPlan } from '../../db/planActions';
import { addDays, formatTime } from '../../domain/dates';
import { chatPrompt, MAX_IMPORT_BYTES, parsePlan, suggestMealTime, type ParsedPlan } from '../../domain/planImport';
import { dayTitle, scheduleLabel, type PlanKind } from '../../domain/plans';
import type { LocalTime } from '../../domain/types';
import { useAction, useApp } from '../../lib/appData';
import { useToast } from '../../lib/toast';
import { itemMeta, KindIcon, kindLabel } from './shared';

type Source = 'paste' | 'file' | 'template';

const EXAMPLE = `## Monday – Upper body
- 18:00 Bench press 4x8 @ 60 kg
- Row 3x10
## Wednesday – Lower body
- 18:00 Squat 4x6 @ 80 kg`;

export function ImportPage() {
  const { today } = useApp();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [source, setSource] = useState<Source>(params.get('from') === 'template' ? 'template' : 'paste');
  const [text, setText] = useState('');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [kind, setKind] = useState<PlanKind | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [mealTimes, setMealTimes] = useState(false);
  const [workoutTime, setWorkoutTime] = useState<LocalTime | ''>('');
  const [cycleDay, setCycleDay] = useState(0);
  const [promptKind, setPromptKind] = useState<PlanKind>('workout');
  const [fileError, setFileError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(text);

  const parsed = useMemo<ParsedPlan | null>(() => {
    if (!deferred.trim()) return null;
    const p = parsePlan(deferred, kind ?? undefined);
    // Quick fixes are applied on top of the parse, so editing the text never loses them.
    const days = p.days.map((d) => ({
      ...d,
      items: d.items.map((it, i) => {
        if (it.time) return it;
        if (mealTimes && p.kind === 'diet') return { ...it, time: suggestMealTime(it.title) };
        if (workoutTime && p.kind === 'workout' && i === 0) return { ...it, time: workoutTime };
        return it;
      }),
    }));
    return { ...p, days, name: name?.trim() || p.name };
  }, [deferred, kind, mealTimes, workoutTime, name]);

  const timed = parsed ? parsed.days.flatMap((d) => d.items).filter((i) => i.time).length : 0;
  const items = parsed ? parsed.days.reduce((n, d) => n + d.items.length, 0) : 0;
  const startDate = parsed?.schedule === 'cycle' ? addDays(today, -cycleDay) : today;
  const template = PLAN_TEMPLATES.find((t) => t.id === templateId);

  const save = useAction(async () => {
    if (!parsed) return null;
    return createPlan(parsed, startDate);
  });

  const load = (t: string) => {
    setText(t);
    setName(null);
    setKind(null);
    setMealTimes(false);
    setWorkoutTime('');
    setCycleDay(0);
  };

  const readFile = async (f: File) => {
    setFileError(null);
    if (/\.(pdf|docx?|xlsx?|pages|numbers|png|jpe?g|heic)$/i.test(f.name)) {
      setFileError('That file type can’t be read here. Open it, copy the text (or export a spreadsheet as CSV), and paste it instead.');
      return;
    }
    if (f.size > MAX_IMPORT_BYTES) {
      setFileError('That file is too big. Plans are usually under 50 KB of text.');
      return;
    }
    try {
      load(await f.text());
      setSource('paste');
    } catch {
      setFileError('Couldn’t read that file.');
    }
  };

  return (
    <div>
      <Link to="/plans" className="mb-3 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
        <ArrowLeft className="size-3.5" /> Plans
      </Link>
      <PageHeader title="Add a plan" subtitle="Paste a workout or meal plan from anywhere, upload a file, or start from a template." />

      <Segmented<Source>
        label="Where the plan comes from"
        value={source}
        onChange={setSource}
        options={[
          { value: 'paste', label: 'Paste text' },
          { value: 'file', label: 'Upload a file' },
          { value: 'template', label: 'Templates' },
        ]}
      />

      <div className="mt-4">
        {source === 'paste' && (
          <div className="space-y-3">
            <Textarea value={text} onChange={(e) => load(e.target.value)} rows={10} placeholder={`Paste your plan here. For example:\n\n${EXAMPLE}`} aria-label="Plan text" className="font-mono text-[13px]" />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                icon={<ClipboardPaste className="size-3.5" />}
                onClick={() =>
                  void navigator.clipboard
                    ?.readText()
                    .then((t) => (t.trim() ? load(t) : toast.show('Your clipboard is empty.', { tone: 'info' })))
                    .catch(() => toast.show('Paste with Ctrl+V or long-press in the box instead.', { tone: 'info' }))
                }
              >
                Paste from clipboard
              </Button>
              {text && (
                <Button size="sm" variant="ghost" onClick={() => load('')}>
                  Clear
                </Button>
              )}
            </div>
            <details className="rounded-xl border border-line bg-surface px-4 py-3 text-[13.5px]">
              <summary className="flex cursor-pointer list-none items-center gap-2 font-medium">
                <Sparkles className="size-4 text-slate" aria-hidden /> Don’t have a plan? Ask ChatGPT for one that imports cleanly
              </summary>
              <div className="mt-3 space-y-2.5">
                <p className="text-ink-2">Copy this prompt, fill in the brackets, paste it into ChatGPT (or any chatbot), then paste its answer above.</p>
                <Segmented<PlanKind>
                  size="sm"
                  label="Prompt for"
                  value={promptKind}
                  onChange={setPromptKind}
                  options={[
                    { value: 'workout', label: 'Workout' },
                    { value: 'diet', label: 'Meal plan' },
                  ]}
                />
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-[12px] text-ink-2">{chatPrompt(promptKind)}</pre>
                <Button
                  size="sm"
                  icon={<Copy className="size-3.5" />}
                  onClick={() =>
                    void navigator.clipboard
                      ?.writeText(chatPrompt(promptKind))
                      .then(() => toast.show('Prompt copied'))
                      .catch(() => toast.show('Couldn’t copy. Select the text and copy it instead.', { tone: 'error' }))
                  }
                >
                  Copy prompt
                </Button>
              </div>
            </details>
          </div>
        )}

        {source === 'file' && (
          <div
            className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void readFile(f);
            }}
          >
            <FileUp className="mb-2 size-6 text-ink-3" strokeWidth={1.6} aria-hidden />
            <p className="font-medium">Drop a file here, or choose one</p>
            <p className="mt-1 max-w-sm text-[13px] text-ink-2">Text, Markdown, CSV (save a spreadsheet as CSV) or a Daybook plan export (.json).</p>
            <input ref={fileRef} type="file" accept=".txt,.md,.markdown,.csv,.tsv,.json,text/plain,text/csv,application/json" className="sr-only" onChange={(e) => e.target.files?.[0] && void readFile(e.target.files[0])} />
            <Button className="mt-4" onClick={() => fileRef.current?.click()}>
              Choose a file
            </Button>
            {fileError && (
              <p role="alert" className="mt-3 text-[13px] text-danger">
                {fileError}
              </p>
            )}
          </div>
        )}

        {source === 'template' && (
          <div className="grid gap-3 sm:grid-cols-2">
            {PLAN_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTemplateId(t.id);
                  load(t.text);
                }}
                className={clsx('rounded-xl border bg-surface p-4 text-left transition-colors hover:border-line-strong', templateId === t.id && text === t.text ? 'border-slate ring-1 ring-slate' : 'border-line')}
              >
                <span className="flex items-center gap-2 text-[15px] font-medium">
                  <KindIcon kind={t.kind} className="text-ink-3" />
                  {t.name}
                </span>
                <span className="mt-1 block text-[13px] text-ink-2">{t.blurb}</span>
                <span className="mt-2 flex flex-wrap gap-1.5">
                  <Badge>{kindLabel(t.kind)}</Badge>
                  <Badge>{t.level}</Badge>
                  <Badge>{t.equipment}</Badge>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {parsed && (
        <section aria-labelledby="preview-title" className="mt-8">
          <h2 id="preview-title" className="font-display mb-3 text-[22px]">
            Check it, then save
          </h2>
          <div className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-card md:p-5">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Field label="Name" htmlFor="plan-name">
                <Input id="plan-name" value={name ?? parsed.name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Type">
                <Segmented<PlanKind>
                  label="Plan type"
                  value={parsed.kind}
                  onChange={setKind}
                  options={[
                    { value: 'workout', label: 'Workout' },
                    { value: 'diet', label: 'Meal plan' },
                  ]}
                />
              </Field>
            </div>

            <p className="text-[13px] text-ink-2">
              {scheduleLabel(parsed)} · {items} item{items === 1 ? '' : 's'} · {timed ? `${timed} with a time (you’ll get a reminder for each)` : 'no times yet'}
              {parsed.waterGoal ? ` · water goal ${parsed.waterGoal} glasses` : ''}
            </p>

            {(parsed.warnings.length > 0 || (!timed && items > 0)) && (
              <div className="space-y-2 rounded-lg bg-surface-2 p-3 text-[13px]">
                {parsed.warnings.map((w) => (
                  <p key={w} className="flex gap-2 text-ink-2">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-ink-3" aria-hidden /> {w}
                  </p>
                ))}
                {parsed.kind === 'diet' && !mealTimes && parsed.days.some((d) => d.items.some((i) => !i.time && suggestMealTime(i.title))) && (
                  <Button size="sm" onClick={() => setMealTimes(true)}>
                    Add usual meal times
                  </Button>
                )}
                {parsed.kind === 'workout' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="wtime" className="text-ink-2">
                      Workout time for days without one:
                    </label>
                    <Input id="wtime" type="time" className="h-8 w-32" value={workoutTime} onChange={(e) => setWorkoutTime(e.target.value as LocalTime | '')} />
                  </div>
                )}
              </div>
            )}

            {parsed.schedule === 'cycle' && (
              <Field label="Which day are you on today?" htmlFor="cycle-day" hint="The cycle carries on from here, whatever the weekday.">
                <Select id="cycle-day" value={cycleDay} onChange={(e) => setCycleDay(Number(e.target.value))}>
                  {parsed.days.map((d, i) => (
                    <option key={d.id} value={i}>
                      {d.label || `Day ${i + 1}`}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <ol className="divide-y divide-line border-t border-line">
              {parsed.days.map((d) => (
                <li key={d.id} className="py-3">
                  <p className="text-[13.5px] font-medium">
                    {dayTitle(parsed, d)}
                    {d.rest && <span className="ml-2 text-ink-3">rest</span>}
                  </p>
                  {d.items.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {d.items.map((it) => (
                        <li key={it.id} className="flex gap-3 text-[13px]">
                          <span className="tnum w-16 shrink-0 text-ink-3">{it.time ? formatTime(it.time) : ''}</span>
                          <span className="min-w-0">
                            <span className="text-ink">{it.title}</span>
                            {itemMeta(it) && <span className="text-ink-3"> · {itemMeta(it)}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>

            {(template || parsed.kind === 'diet') && <p className="text-[12px] leading-relaxed text-ink-3">{PLAN_SAFETY}</p>}

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button
                variant="primary"
                busy={save.busy}
                disabled={!items}
                onClick={() =>
                  void save.run().then((id) => {
                    if (!id) return;
                    toast.show(timed ? 'Plan added. Reminders are on for each timed item.' : 'Plan added');
                    navigate(`/plans/${id}`);
                  })
                }
              >
                Save plan
              </Button>
              <p className="self-center text-[12px] text-ink-3">You can edit anything afterwards.</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
