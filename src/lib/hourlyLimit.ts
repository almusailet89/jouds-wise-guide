import type { Lang } from './i18n';

export interface HourlyLimit { limit: number; is_signature: boolean; resets_at: string }

/** Shown when someone has used all their chat messages for the hour. */
export function hourlyLimitNotice({ limit, is_signature, resets_at }: HourlyLimit, lang: Lang, now = Date.now()) {
  const minutes = Math.max(1, Math.ceil((new Date(resets_at).getTime() - now) / 60_000));
  return lang === 'ar'
    ? {
        title: 'وصلت حد الرسائل لهذه الساعة',
        description: `الحد ${limit} رسالة في الساعة، ويتجدد بعد ${minutes} دقيقة.${is_signature ? '' : ' باقة المميزة تتيح 200 رسالة في الساعة.'}`,
      }
    : {
        title: 'You\'ve reached this hour\'s message limit',
        description: `The limit is ${limit} messages an hour. It resets in ${minutes} min.${is_signature ? '' : ' Signature allows 200 an hour.'}`,
      };
}
