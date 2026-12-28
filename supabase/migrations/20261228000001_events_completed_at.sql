-- Lets an event be marked done. The app already sends and reads this column
-- (SmartCalendar, CalendarListView, DayDeck); without it, adding an event from
-- the calendar is rejected because the insert includes completed_at.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.events.completed_at IS 'When the user marked the event done; null = open';
