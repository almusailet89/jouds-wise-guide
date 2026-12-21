/**
 * Loads SKILL.md files from disk and concatenates the active ones into the
 * system prompt. Only used by claude-chat. Inert when ENABLE_SKILLS is false.
 */

const SKILL_IDS = [
  'jood-brand-guardian',
  'zakat-engine',
  'prayer-aware-planner',
  'saudi-finance-insight',
  'majlis-conversation',
] as const;
export type SkillId = typeof SKILL_IDS[number];

const cache = new Map<SkillId, string>();

async function readSkill(id: SkillId): Promise<string> {
  if (cache.has(id)) return cache.get(id)!;
  const url = new URL(`./${id}/SKILL.md`, import.meta.url);
  try {
    const text = await Deno.readTextFile(url);
    cache.set(id, text);
    return text;
  } catch (_err) {
    cache.set(id, '');
    return '';
  }
}

export function selectSkills(message: string, voice_mode: boolean): SkillId[] {
  const active: SkillId[] = ['jood-brand-guardian'];
  if (voice_mode) active.push('majlis-conversation');

  if (/zakat|zakah|زكاة|nisab|nisab|hawl|حول|نصاب/i.test(message)) active.push('zakat-engine');
  if (/prayer|fajr|dhuhr|asr|maghrib|isha|صلاة|plan my (day|week)|رتب|اجدول/i.test(message)) active.push('prayer-aware-planner');
  if (/tadawul|tasi|sukuk|sama|aramco|rajhi|halal|riba|2222|1120|ريت|مرابحة|تداول|صكوك/i.test(message)) active.push('saudi-finance-insight');

  return active;
}

export async function buildSkillSection(ids: SkillId[]): Promise<string> {
  const parts = await Promise.all(ids.map(readSkill));
  return parts
    .filter(Boolean)
    .map(t => `\n\n--- SKILL ---\n${t}\n--- END SKILL ---`)
    .join('');
}
