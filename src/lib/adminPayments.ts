const NAMES: Record<string, string> = {
  card: 'Cards (Visa, Mastercard and others)',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
};

/** Stripe's key as a readable name: "us_bank_account" becomes "Us bank account". */
export function methodName(key: string): string {
  const words = key.replace(/_/g, ' ');
  return NAMES[key] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
