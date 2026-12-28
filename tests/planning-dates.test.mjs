import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, movedEventTimes, toDateInput, toTimeInput } from '../src/lib/planningDates.ts';

const at = (s) => new Date(s).toISOString();
const event = (start, end) => ({ starts_at: start, ends_at: end, start_at: start, end_at: end });

test('a moved event keeps its length, across midnight too', () => {
  const moved = movedEventTimes(event(at('2026-12-28T10:00:00'), at('2026-12-28T12:30:00')), '2027-01-04', '23:00');
  assert.equal(moved.starts_at, at('2027-01-04T23:00:00'));
  assert.equal(moved.ends_at, at('2027-01-05T01:30:00'));
  assert.equal(moved.start_at, moved.starts_at);
  assert.equal(moved.end_at, moved.ends_at);
});

test('legacy columns are used when the newer ones are empty', () => {
  const moved = movedEventTimes({ starts_at: null, ends_at: null, start_at: at('2026-12-28T10:00:00'), end_at: at('2026-12-28T11:00:00') }, '2026-12-29', '10:00');
  assert.equal(moved.ends_at, at('2026-12-29T11:00:00'));
});

test('an event with no end stays open-ended; all-day starts at midnight', () => {
  const moved = movedEventTimes(event(at('2026-12-28T00:00:00'), null), '2026-12-30', '');
  assert.equal(moved.starts_at, at('2026-12-30T00:00:00'));
  assert.equal(moved.ends_at, null);
});

test('dates use local time and roll over the year', () => {
  assert.equal(toDateInput(addDays(new Date('2026-12-31T23:30:00'), 1)), '2027-01-01');
  assert.equal(toTimeInput(new Date('2026-12-31T09:05:00')), '09:05');
});
