import { Bell, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui';
import { notificationSupport, requestPermission } from '../../lib/notifications';
import { useApp } from '../../lib/appData';

const KEY = 'daybook-notify-prompt-dismissed';

function dismissedBefore(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * One tap to allow notifications, shown on Today only when reminders are set up to notify but the
 * browser hasn't been asked yet. Saves a trip to Settings; hidden for good once dismissed.
 */
export function NotifyPrompt() {
  const { data } = useApp();
  const [perm, setPerm] = useState(() => notificationSupport().permission);
  const [hidden, setHidden] = useState(dismissedBefore);
  const wants = data.reminders.some((r) => r.enabled && r.delivery === 'system') || data.plans.some((p) => p.active && p.notify.delivery === 'system' && (p.notify.items || p.notify.summaryAt));
  if (hidden || perm !== 'default' || !wants) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* storage unavailable: hide for this visit only */
    }
    setHidden(true);
  };
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <Bell className="mt-0.5 size-4 shrink-0 text-slate" strokeWidth={1.7} aria-hidden />
      <div className="min-w-0 flex-1 text-[13.5px]">
        <p className="font-medium text-ink">Let reminders pop up</p>
        <p className="text-ink-2">Your reminders are set, but this browser hasn’t been allowed to show them yet.</p>
        <Button size="sm" variant="primary" className="mt-2" onClick={() => void requestPermission().then(setPerm)}>
          Allow notifications
        </Button>
      </div>
      <button type="button" className="text-ink-3 hover:text-ink" aria-label="Don’t ask again" title="Don’t ask again" onClick={dismiss}>
        <X className="size-4" />
      </button>
    </div>
  );
}
