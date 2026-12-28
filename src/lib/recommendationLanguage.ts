type TipLanguage = 'ar' | 'en';

interface TipText {
  title: string;
  body?: string | null;
  signals?: unknown;
}

/** Language a saved recommendation was written in. Older rows carry no label, so read the text. */
export function recommendationLanguage(rec: TipText): TipLanguage {
  const saved = (rec.signals as { language?: unknown } | null | undefined)?.language;
  if (saved === 'ar' || saved === 'en') return saved;
  return /[\u0621-\u064A]/.test(`${rec.title} ${rec.body ?? ''}`) ? 'ar' : 'en';
}
