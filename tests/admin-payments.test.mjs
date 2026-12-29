import test from 'node:test';
import assert from 'node:assert/strict';
import { readMethods } from '../supabase/functions/_shared/stripe-setup.ts';
import { methodName } from '../src/lib/adminPayments.ts';

const method = (value) => ({ available: true, display_preference: { preference: 'none', value } });

test('payment methods come from the default Stripe configuration, switched on ones first', () => {
  const methods = readMethods([
    { is_default: false, active: true, link: method('on') },
    { is_default: true, active: true, id: 'pmc_1', parent: null, alipay: method('off'), card: method('on') },
  ]);
  assert.deepEqual(methods, [{ key: 'card', enabled: true }, { key: 'alipay', enabled: false }]);
});

test('no configuration means no methods, not an error', () => {
  assert.deepEqual(readMethods([]), []);
});

test('method names are readable', () => {
  assert.equal(methodName('apple_pay'), 'Apple Pay');
  assert.equal(methodName('samsung_pay'), 'Samsung pay');
});
