import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CalendarDays, Check, CheckSquare, MapPin, Repeat, X } from 'lucide-react';
import { SwipeDeck } from '@/components/ui/swipe-deck';
import { TONE, type Tone } from '@/components/ui/glass';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToastAction } from '@/components/ui/toast';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/useLanguage';
import type { EventRow, Task } from '@/hooks/useDatabase';
import { addDays, movedEventTimes, toDateInput, toTimeInput } from '@/lib/planningDates';
import { cn } from '@/lib/utils';

// The day's open events, tasks and habits as one swipeable deck, with
// Done / Reschedule / Cancel acting on the card in front.

interface DeckHabit { id: string; name: string; icon: string | null }

type DeckItem =
  | { id: string; kind: 'event'; title: string; event: EventRow }
  | { id: string; kind: 'task'; title: string; task: Task }
  | { id: string; kind: 'habit'; title: string; habit: DeckHabit };

interface DayDeckProps {
  day: Date;
  events: EventRow[];
  tasks: Task[];
  habits: DeckHabit[];
  updateTask: (id: string, updates: Partial<Task>) => Promise<boolean>;
  updateEvent: (id: string, updates: Partial<EventRow>) => Promise<boolean>;
  deleteEvent: (id: string) => Promise<boolean>;
  toggleHabit: (id: string, day: Date) => Promise<boolean>;
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;
const eventStart = (e: EventRow) => e.starts_at ?? e.start_at;

export const DayDeck: React.FC<DayDeckProps> = ({
  day, events, tasks, habits, updateTask, updateEvent, deleteEvent, toggleHabit,
}) => {
  const { lang, dir } = useLanguage();
  const { toast } = useToast();
  const tx = (ar: string, en: string) => (lang === 'ar' ? ar : en);

  const [index, setIndex] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // acted on, waiting for the server
  const [moving, setMoving] = useState<DeckItem | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [cancelling, setCancelling] = useState<DeckItem | null>(null);

  const items = useMemo<DeckItem[]>(() => [
    ...[...events]
      .sort((a, b) => (eventStart(a) ?? '').localeCompare(eventStart(b) ?? ''))
      .map(event => ({ id: `event-${event.id}`, kind: 'event' as const, title: event.title, event })),
    ...[...tasks]
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
      .map(task => ({ id: `task-${task.id}`, kind: 'task' as const, title: task.title, task })),
    ...habits.map(habit => ({ id: `habit-${habit.id}`, kind: 'habit' as const, title: habit.name, habit })),
  ].filter(item => !hidden.has(item.id)), [events, tasks, habits, hidden]);

  // Once an item has really left the day, forget it, so reopening it later shows its card again.
  useEffect(() => {
    const present = new Set([
      ...events.map(e => `event-${e.id}`), ...tasks.map(t => `task-${t.id}`), ...habits.map(h => `habit-${h.id}`),
    ]);
    setHidden(prev => {
      const next = new Set([...prev].filter(id => present.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [events, tasks, habits]);

  const active = Math.min(index, items.length - 1);
  const current = items[active];

  const setItemHidden = (id: string, hide: boolean) => setHidden(prev => {
    const next = new Set(prev);
    if (hide) next.add(id); else next.delete(id);
    return next;
  });

  /** Take the card off the deck at once; put it back if saving fails or the user undoes it. */
  const act = async (item: DeckItem, title: string, save: () => Promise<boolean>, undo?: () => Promise<boolean>) => {
    setItemHidden(item.id, true);
    const saved = await save();
    if (!saved) { setItemHidden(item.id, false); return; }
    toast({
      title,
      description: <bdi>{item.title}</bdi>,
      action: undo && (
        <ToastAction
          altText={tx('تراجع', 'Undo')}
          onClick={async () => { if (await undo()) setItemHidden(item.id, false); }}
        >
          {tx('تراجع', 'Undo')}
        </ToastAction>
      ),
    });
  };

  const complete = (item: DeckItem) => {
    const now = new Date().toISOString();
    const title = tx('تم ✓', 'Done ✓');
    if (item.kind === 'task') {
      const { id, status, completed_at } = item.task;
      act(item, title,
        () => updateTask(id, { status: 'completed', completed_at: now }),
        () => updateTask(id, { status, completed_at }));
    } else if (item.kind === 'event') {
      act(item, title,
        () => updateEvent(item.event.id, { completed_at: now }),
        () => updateEvent(item.event.id, { completed_at: null }));
    } else {
      act(item, title, () => toggleHabit(item.habit.id, day), () => toggleHabit(item.habit.id, day));
    }
  };

  const cancel = (item: DeckItem) => {
    if (item.kind === 'task') {
      const { id, status, completed_at } = item.task;
      act(item, tx('أُلغيت المهمة', 'Task cancelled'),
        () => updateTask(id, { status: 'cancelled', completed_at: null }),
        () => updateTask(id, { status, completed_at }));
    } else {
      setCancelling(item); // events are deleted, so ask first
    }
  };

  const openMove = (item: DeckItem) => {
    const base = toDateInput(day);
    setMoveDate(toDateInput(addDays(new Date(`${base}T00:00:00`), 1)));
    const start = item.kind === 'event' ? eventStart(item.event) : null;
    setMoveTime(start && item.kind === 'event' && !item.event.all_day ? toTimeInput(new Date(start)) : '');
    setMoving(item);
  };

  const confirmMove = () => {
    const item = moving;
    if (!item || !moveDate) return;
    setMoving(null);
    const title = tx('تغيّر الموعد', 'Rescheduled');
    if (item.kind === 'task') {
      const { id, due_date } = item.task;
      // Moving to the same day keeps the card where it is.
      if (moveDate === due_date) return;
      act(item, title, () => updateTask(id, { due_date: moveDate }), () => updateTask(id, { due_date }));
    } else if (item.kind === 'event') {
      const { id, starts_at, ends_at, start_at, end_at } = item.event;
      const times = movedEventTimes(item.event, moveDate, moveTime);
      act(item, title,
        async () => {
          const saved = await updateEvent(id, times);
          if (saved && moveDate === toDateInput(day)) setItemHidden(item.id, false); // only the time changed
          return saved;
        },
        () => updateEvent(id, { starts_at, ends_at, start_at, end_at }));
    }
  };

  if (!current) return null;

  const tone = (item: DeckItem): Tone =>
    item.kind === 'event' ? 'brand' : item.kind === 'habit' ? 'positive' : item.task.priority === 'high' ? 'warning' : 'neutral';

  const iconTile = (item: DeckItem, small = false) => {
    const look = TONE[tone(item)];
    return (
      <span className={cn('flex shrink-0 items-center justify-center rounded-xl border', small ? 'h-7 w-7 text-sm' : 'h-10 w-10 text-lg', look.bg, look.border, look.text)}>
        {item.kind === 'event' && <CalendarDays className={small ? 'h-3.5 w-3.5' : 'h-5 w-5'} />}
        {item.kind === 'task' && <CheckSquare className={small ? 'h-3.5 w-3.5' : 'h-5 w-5'} />}
        {item.kind === 'habit' && (item.habit.icon ?? '⭐')}
      </span>
    );
  };

  const kindLabel = { event: tx('موعد', 'Event'), task: tx('مهمة', 'Task'), habit: tx('عادة', 'Habit') };
  const priorityLabel = {
    high: tx('أولوية عالية', 'High priority'), medium: tx('أولوية متوسطة', 'Medium priority'), low: tx('أولوية منخفضة', 'Low priority'),
  };
  const repeatLabel: Record<string, string> = {
    daily: tx('يومياً', 'Daily'), weekly: tx('أسبوعياً', 'Weekly'), monthly: tx('شهرياً', 'Monthly'), yearly: tx('سنوياً', 'Yearly'),
  };

  const details = (item: DeckItem) => {
    if (item.kind === 'habit') return tx('عادة اليوم', "Today's habit");
    if (item.kind === 'task') return priorityLabel[item.task.priority];
    const start = eventStart(item.event);
    if (item.event.all_day || !start) return tx('طوال اليوم', 'All day');
    return new Date(start).toLocaleTimeString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit' });
  };

  const repeats = current.kind === 'event' && !!current.event.recurrence;
  // A repeating event is one row for every occurrence, so only deleting the series makes sense.
  const canMove = current.kind !== 'habit' && !repeats;
  // `completed_at` is absent from events until its migration has run.
  const canComplete = current.kind !== 'event' || (!repeats && 'completed_at' in current.event);
  const canCancel = current.kind !== 'habit';

  const actionClass = 'flex min-h-[52px] flex-1 flex-col items-center justify-center gap-1 rounded-xl border text-[11px] font-medium transition-[transform,background-color] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:active:scale-100';

  return (
    <div dir={dir}>
      <SwipeDeck
        items={items}
        index={active}
        onIndexChange={setIndex}
        dir={dir}
        labels={{ deck: tx('بطاقات اليوم', "The day's cards"), previous: tx('البطاقة السابقة', 'Previous card'), next: tx('البطاقة التالية', 'Next card') }}
        renderEdge={item => iconTile(item, true)}
        renderCard={item => (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-2">
              {iconTile(item)}
              <span className="text-[11px] text-foreground/70">{kindLabel[item.kind]}</span>
            </div>
            <p className="mt-3 line-clamp-3 text-start text-sm font-bold leading-snug text-foreground"><bdi>{item.title}</bdi></p>
            <div className="mt-auto space-y-1 text-[11px] text-foreground/75">
              <p>{details(item)}</p>
              {item.kind === 'event' && item.event.location && (
                <p className="flex items-center gap-1"><MapPin className="h-3 w-3 shrink-0" /><bdi className="truncate">{item.event.location}</bdi></p>
              )}
              {item.kind === 'event' && item.event.recurrence && (
                <p className="flex items-center gap-1"><Repeat className="h-3 w-3 shrink-0" />{repeatLabel[item.event.recurrence] ?? item.event.recurrence}</p>
              )}
            </div>
          </div>
        )}
      />

      <div className="mx-auto mt-1 flex max-w-sm gap-2">
        {canComplete && (
          <button type="button" onClick={() => complete(current)} className={cn(actionClass, TONE.positive.bg, TONE.positive.border, TONE.positive.text, 'hover:bg-emerald-500/20')}>
            <Check className="h-4 w-4" />{tx('تم', 'Done')}
          </button>
        )}
        {canMove && (
          <button type="button" onClick={() => openMove(current)} className={cn(actionClass, TONE.neutral.bg, TONE.neutral.border, 'text-foreground/85 hover:bg-foreground/10')}>
            <CalendarClock className="h-4 w-4" />{tx('تغيير الموعد', 'Reschedule')}
          </button>
        )}
        {canCancel && (
          <button type="button" onClick={() => cancel(current)} className={cn(actionClass, TONE.negative.bg, TONE.negative.border, TONE.negative.text, 'hover:bg-rose-500/20')}>
            <X className="h-4 w-4" />{repeats ? tx('إلغاء كل التكرارات', 'Cancel all repeats') : tx('إلغاء', 'Cancel')}
          </button>
        )}
      </div>

      {/* Reschedule */}
      <Dialog open={!!moving} onOpenChange={open => !open && setMoving(null)}>
        <DialogContent className="max-w-sm" dir={dir}>
          <DialogHeader>
            <DialogTitle className="text-base">{tx('تغيير الموعد', 'Reschedule')}</DialogTitle>
            <DialogDescription><bdi>{moving?.title}</bdi></DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              {[{ days: 1, label: tx('اليوم التالي', 'Next day') }, { days: 7, label: tx('بعد أسبوع', 'In a week') }].map(({ days, label }) => {
                const value = toDateInput(addDays(day, days));
                return (
                  <Button key={days} type="button" size="sm" variant={moveDate === value ? 'default' : 'outline'} aria-pressed={moveDate === value} className="flex-1" onClick={() => setMoveDate(value)}>
                    {label}
                  </Button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <div className="flex-1">
                <Label htmlFor="deck-move-date" className="text-xs">{tx('التاريخ', 'Date')}</Label>
                <Input id="deck-move-date" type="date" value={moveDate} onChange={e => setMoveDate(e.target.value)} className="mt-1" />
              </div>
              {moveTime && (
                <div className="flex-1">
                  <Label htmlFor="deck-move-time" className="text-xs">{tx('الوقت', 'Time')}</Label>
                  <Input id="deck-move-time" type="time" required value={moveTime} onChange={e => e.target.value && setMoveTime(e.target.value)} className="mt-1" />
                </div>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setMoving(null)}>{tx('رجوع', 'Back')}</Button>
            <Button onClick={confirmMove} disabled={!moveDate}>{tx('حفظ', 'Save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancelling an event deletes it */}
      <AlertDialog open={!!cancelling} onOpenChange={open => !open && setCancelling(null)}>
        <AlertDialogContent className="max-w-sm" dir={dir}>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx('إلغاء الموعد؟', 'Cancel this event?')}</AlertDialogTitle>
            <AlertDialogDescription>
              <bdi className="font-medium text-foreground">{cancelling?.title}</bdi>{' '}
              {cancelling?.kind === 'event' && cancelling.event.recurrence
                ? tx('سيُحذف مع كل تكراراته من تقويمك، ولا يمكن استرجاعه.', 'and all its repeats will be removed from your calendar. This cannot be undone.')
                : tx('سيُحذف من تقويمك، ولا يمكن استرجاعه.', 'will be removed from your calendar. This cannot be undone.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{tx('الاحتفاظ به', 'Keep it')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const item = cancelling;
                if (item?.kind === 'event') act(item, tx('أُلغي الموعد', 'Event cancelled'), () => deleteEvent(item.event.id));
              }}
            >
              {tx('إلغاء الموعد', 'Cancel event')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
