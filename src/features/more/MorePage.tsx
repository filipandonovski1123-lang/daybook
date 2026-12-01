import { Award, ChevronRight, Dumbbell, Library, List, ListChecks, NotebookPen, Settings, Target, Timer } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '../../components/ui';

const ITEMS = [
  { to: '/challenge', label: 'Today’s challenge', hint: 'Detail, measurements and evidence', icon: Target },
  { to: '/plans', label: 'Plans', hint: 'Workouts and meal plans: import, tick off, reminders', icon: Dumbbell },
  { to: '/habits', label: 'Habits', hint: 'Weekly rotation, targets and history', icon: ListChecks },
  { to: '/summary', label: 'Summary', hint: 'Your program at a glance — shareable', icon: Award },
  { to: '/reflection', label: 'Reflections', hint: 'Evening check-in and journal', icon: NotebookPen },
  { to: '/plan', label: 'Your plan', hint: 'Length, challenges and swapping days', icon: List },
  { to: '/library', label: 'Library', hint: 'Browse every challenge and create your own', icon: Library },
  { to: '/calendar', label: 'All challenges', hint: 'Calendar and list view', icon: List },
  { to: '/tools', label: 'Tools', hint: 'Focus timer, tests and stopwatches', icon: Timer },
  { to: '/settings', label: 'Settings', hint: 'Reminders, Hard Mode, data', icon: Settings },
] as const;

export function MorePage() {
  return (
    <div>
      <PageHeader title="More" />
      <ul className="divide-y divide-line border-y border-line">
        {ITEMS.map((i) => (
          <li key={i.to}>
            <Link to={i.to} className="flex items-center gap-4 py-4">
              <span className="flex size-9 items-center justify-center rounded-md bg-surface-2 text-ink-2">
                <i.icon className="size-[18px]" strokeWidth={1.6} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px]">{i.label}</span>
                <span className="block text-[12.5px] text-ink-3">{i.hint}</span>
              </span>
              <ChevronRight className="size-4 text-ink-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
