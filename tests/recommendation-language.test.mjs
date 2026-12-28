import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendationLanguage } from '../src/lib/recommendationLanguage.ts';

test('the saved label wins, even when the text quotes the other language', () => {
  assert.equal(recommendationLanguage({ title: 'Finish "إرسال العرض"', signals: { language: 'en' } }), 'en');
});

test('older rows without a label are read from their text', () => {
  assert.equal(recommendationLanguage({ title: 'كيف تشعر اليوم؟', signals: null }), 'ar');
  assert.equal(recommendationLanguage({ title: 'How are you today?', body: null, signals: {} }), 'en');
});
