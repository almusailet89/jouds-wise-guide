import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../supabase/functions/_shared/stripe-revenue.ts';
import { revenueNotes } from '../src/lib/adminRevenue.ts';

const sub = (status, riyals, interval = 'month', extra = {}) => ({
  id: 'x', status, currency: 'sar',
  items: { data: [{ quantity: 1, price: { unit_amount: riyals * 100, recurring: { interval, interval_count: 1 } } }] },
  ...extra,
});

test('MRR adds real prices and spreads yearly plans over 12 months', () => {
  assert.equal(summarize([sub('active', 59), sub('active', 89), sub('active', 600, 'year')]).mrr_sar, 198);
});

test('trials count but bring no revenue, and unpaid sign-ups are ignored', () => {
  const r = summarize([sub('trialing', 89), sub('past_due', 59), sub('incomplete', 89), sub('paused', 89)]);
  assert.deepEqual([r.active, r.trialing, r.past_due, r.mrr_sar], [1, 1, 1, 59]);
});

test('lasting discounts lower MRR, one-time ones do not', () => {
  const half = (duration) => ({ discounts: [{ coupon: { percent_off: 50, duration } }] });
  assert.equal(summarize([sub('active', 60, 'month', half('forever'))]).mrr_sar, 30);
  assert.equal(summarize([sub('active', 60, 'month', half('once'))]).mrr_sar, 60);
  assert.equal(summarize([sub('active', 120, 'year', { discounts: [{ coupon: { amount_off: 1200, duration: 'forever' } }] })]).mrr_sar, 9);
});

test('other currencies are counted but kept out of the SAR total', () => {
  const r = summarize([sub('active', 59), sub('active', 20, 'month', { currency: 'usd' })]);
  assert.deepEqual([r.active, r.mrr_sar, r.other_currency], [2, 59, 1]);
});

test('Stripe being unreachable never looks like zero subscribers', () => {
  assert.equal(revenueNotes(null).mrr, 'Could not reach Stripe');
  assert.deepEqual(revenueNotes(undefined), {});
});
