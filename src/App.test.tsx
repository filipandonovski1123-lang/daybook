import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { ensureSeeded, updateSettings } from './db/actions';
import { db } from './db/db';
import { addDays, todayIn } from './domain/dates';

beforeAll(() => {
  // jsdom gaps
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, onchange: null, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  window.scrollTo = () => {};
});

beforeEach(async () => {
  await db.delete();
  await db.open();
  await ensureSeeded();
  await updateSettings({ timezone: 'Australia/Sydney' });
  window.location.hash = '#/';
});

describe('app', () => {
  it('shows a landing page with every skill track before setup', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Build real skills, one day at a time.', level: 1 }, { timeout: 10_000 });
    for (const t of ['Focus & Discipline', 'Money', 'Self-Reliance']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.queryByText('One new skill a day.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    await screen.findByText('One new skill a day.', undefined, { timeout: 10_000 });
  });

  it('onboards with a future start date and shows the countdown, then logs a habit that persists', async () => {
    const user = userEvent.setup();
    render(<App />);
    // New visitors land on the landing page first.
    await screen.findByRole('heading', { name: 'Build real skills, one day at a time.', level: 1 }, { timeout: 10_000 });
    await user.click(screen.getAllByRole('button', { name: 'Start your plan' })[0]!);
    await screen.findByText('One new skill a day.', undefined, { timeout: 10_000 });
    await user.type(screen.getByLabelText(/What should we call you/), 'Sam');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Start date is required: Continue is disabled until one is chosen.
    expect(screen.getByRole('button', { name: 'Pick a date' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Tomorrow' }));
    const tomorrow = addDays(todayIn('Australia/Sydney'), 1);
    expect(screen.getByLabelText('Start date')).toHaveValue(tomorrow);
    expect(screen.getByText(/Day 1:/)).toBeInTheDocument();

    // Challenges (a generated plan is ready) → Habits → Reminders
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Your plan' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /^Signature 30/ }));
    expect(screen.getAllByRole('button', { name: /^Swap day/ })).toHaveLength(30);
    await user.click(screen.getByRole('radio', { name: '14' }));
    expect(screen.getAllByRole('button', { name: /^Swap day/ })).toHaveLength(14);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    // New users start with a few habits; more are one tap away.
    expect(screen.getByRole('checkbox', { name: /Sleep/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Room reset/ })).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: /Room reset/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Start my program' }));

    // The app chunk loads lazily after onboarding; give it time on a busy machine.
    await screen.findByText(/starts in 1 day/, undefined, { timeout: 10_000 });
    expect((await db.program.get('program'))?.startDate).toBe(tomorrow);
    expect((await db.settings.get('settings'))?.hardMode).toBe(false);
    expect((await db.program.get('program'))?.length).toBe(14);
    expect(await db.challenges.count()).toBe(14);
    // Hard Mode bar only appears once the program is active.
    expect(screen.queryByText(/left today/)).not.toBeInTheDocument();

    // One-tap habit logging persists to IndexedDB.
    await user.click(screen.getByRole('button', { name: 'Complete Room reset' }));
    const today = todayIn('Australia/Sydney');
    await waitFor(async () => expect((await db.habitEntries.get(`tidy|${today}`))?.status).toBe('done'));
    expect(await screen.findByRole('button', { name: 'Undo Room reset' })).toHaveAttribute('aria-pressed', 'true');
  }, 20_000); // Full onboarding walk-through; slow on busy machines.

  it('keeps the private habit discreet and lets it be hidden from Today', async () => {
    await db.habits.update('personal', { enabled: true });
    await db.program.put({ id: 'program', name: '30-Day Challenge', startDate: todayIn('Australia/Sydney'), endDate: addDays(todayIn('Australia/Sydney'), 29), length: 30, mode: 'signature', themes: [], curve: 'steady', restEvery: 0, tracks: [], timeBudget: 'medium', wildcards: 'some', includeFun: true, startedAt: null, history: [] });
    await updateSettings({ onboarded: true });
    render(<App />);
    await screen.findByRole('heading', { name: 'Learn to Juggle Three Balls', level: 1 });
    const personal = screen.getByRole('heading', { name: 'Personal habit goals' }).parentElement!;
    expect(within(personal).getByText('Personal habit goal')).toBeInTheDocument();
    expect(screen.queryByText(/sexual|porn/i)).not.toBeInTheDocument();
    await updateSettings({ hideSensitiveOnToday: true });
    await waitFor(() => expect(screen.queryByText('Personal habit goal')).not.toBeInTheDocument());
  });

  it('every navigation item is a reachable link', async () => {
    await db.program.put({ id: 'program', name: '30-Day Challenge', startDate: todayIn('Australia/Sydney'), endDate: addDays(todayIn('Australia/Sydney'), 29), length: 30, mode: 'signature', themes: [], curve: 'steady', restEvery: 0, tracks: [], timeBudget: 'medium', wildcards: 'some', includeFun: true, startedAt: null, history: [] });
    await updateSettings({ onboarded: true });
    render(<App />);
    await screen.findByRole('heading', { name: 'Learn to Juggle Three Balls', level: 1 });
    const [sidebar, tabs] = screen.getAllByRole('navigation', { name: 'Main' });
    for (const name of ['Today', 'Calendar', 'Challenge', 'Habits', 'Progress', 'Reflections']) expect(within(sidebar!).getByRole('link', { name })).toBeInTheDocument();
    for (const name of ['Today', 'Calendar', 'Progress', 'More']) expect(within(tabs!).getByRole('link', { name })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Secondary' })).getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Skip to content')).toBeInTheDocument();
  });
});
