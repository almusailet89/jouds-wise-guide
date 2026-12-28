import test from 'node:test';
import assert from 'node:assert/strict';
import { pickPlan, SIGNATURE_PRODUCT_ID, SIGNATURE_PRICE_ID, ESSENTIAL_PRICE_ID } from '../supabase/functions/_shared/stripe-plan.ts';
import { classify } from '../supabase/functions/_shared/provider-check.ts';
import { keyResult } from '../src/lib/providerStatus.ts';
import { hourlyLimitNotice } from '../src/lib/hourlyLimit.ts';

const sub = (status, price, extra = {}) => ({ id: 's', status, items: { data: [{ current_period_end: 1800000000, price }] }, ...extra });
const essential = { id: ESSENTIAL_PRICE_ID, product: 'prod_e', recurring: { interval: 'month' } };
const signature = { id: SIGNATURE_PRICE_ID, product: SIGNATURE_PRODUCT_ID, recurring: { interval: 'month' } };

test('Signature is recognised, with the period read from the item', () => {
  const plan = pickPlan([sub('active', signature)]);
  assert.equal(plan.tier, 'signature');
  assert.equal(plan.periodEnd, new Date(1800000000 * 1000).toISOString());
});

test('a new price on the Signature product still counts', () => {
  const plan = pickPlan([sub('active', { ...signature, id: 'price_new', recurring: { interval: 'year' } })]);
  assert.deepEqual([plan.tier, plan.interval], ['signature', 'annual']);
});

test('active beats past due, then Signature beats Essential', () => {
  assert.equal(pickPlan([sub('past_due', signature), sub('active', essential)]).tier, 'essential');
  assert.equal(pickPlan([sub('active', essential), sub('active', signature)]).tier, 'signature');
});

test('ended or missing subscriptions give no plan', () => {
  assert.equal(pickPlan([sub('canceled', signature), sub('incomplete', signature)]), null);
  assert.equal(pickPlan([]), null);
});

test('no credits is told apart from a busy provider and a bad key', () => {
  assert.equal(classify(429, 'You have no credits remaining.'), 'no_credits');
  assert.equal(classify(429, '{"code":"insufficient_quota"}'), 'no_credits');
  assert.equal(classify(429, 'Rate limit reached for requests'), 'busy');
  assert.equal(classify(401, 'Incorrect API key'), 'invalid_key');
  assert.equal(classify(400, 'API key not valid'), 'invalid_key');
  assert.equal(classify(500, ''), 'unavailable');
  assert.equal(classify(200, ''), 'ok');
});

test('a key without credits is never reported as working', () => {
  assert.equal(keyResult('no_credits', false).tone, 'warning');
  assert.match(keyResult('no_credits', true).text, /saved.*no credits/i);
});

test('the limit notice follows the language and plan', () => {
  const now = Date.parse('2026-12-29T10:45:00Z');
  const base = { limit: 60, is_signature: false, resets_at: '2026-12-29T11:00:00Z' };
  assert.match(hourlyLimitNotice(base, 'en', now).description, /60 messages.*15 min.*Signature/);
  assert.doesNotMatch(hourlyLimitNotice({ ...base, limit: 200, is_signature: true }, 'en', now).description, /Signature/);
  assert.match(hourlyLimitNotice(base, 'ar', now).description, /60 رسالة/);
});
