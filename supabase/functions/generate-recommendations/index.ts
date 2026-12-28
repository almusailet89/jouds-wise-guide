import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { FINANCE_ENABLED } from "../_shared/finance-scope.ts";
import { checkAndIncrementRateLimit } from "../_shared/rate-limit.ts";

// 2026-12-21 security hardening: 10 generations per user per hour.

const isFinanceLabel = (v: unknown) => v === 'finance' || v === 'financial';

const ANTHROPIC_API = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-haiku-4-5-20251001';

/** First steps for someone with little data. Only suggests what is really missing. */
function starterTips(lang: 'ar' | 'en', has: { moods: number; tasks: number; habits: number }) {
  const pick = (ar: string, en: string) => (lang === 'en' ? en : ar);
  const tips = [];
  if (!has.tasks) tips.push({
    kind: 'planning', priority: 8,
    title: pick('ابدأ بمهمة واحدة', 'Start with one task'),
    body: pick('ما عندك مهام مفتوحة الآن. أضف مهمة صغيرة تبغى تنجزها اليوم.', 'You have no open tasks right now. Add one small thing you want to finish today.'),
    cta_label: pick('إضافة مهمة', 'Add a task'), cta_target: 'planning',
  });
  if (!has.moods) tips.push({
    kind: 'mood', priority: 7,
    title: pick('كيف مزاجك اليوم؟', 'How are you feeling today?'),
    body: pick('ما سجّلت مزاجك بعد. من تبويب المزاج في هذه الصفحة تقدر تسجّله في ثوانٍ.', 'You haven\'t logged a mood yet. The Mood tab on this page takes a few seconds.'),
    cta_label: null, cta_target: null,
  });
  if (!has.habits) tips.push({
    kind: 'planning', priority: 6,
    title: pick('اختر عادة يومية بسيطة', 'Pick one simple daily habit'),
    body: pick('ما عندك عادات نشطة. عادة صغيرة كل يوم أسهل في الاستمرار.', 'You have no active habits. A small one is easier to keep up every day.'),
    cta_label: pick('إضافة عادة', 'Add a habit'), cta_target: 'planning',
  });
  return tips.map(tip => ({ ...tip, confidence: 0.6 }));
}

serve(async (req) => {
  const cors = corsHeadersFor(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: cors });

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const anonClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  );

  const { data: { user }, error: authErr } = await anonClient.auth.getUser(
    authHeader.replace('Bearer ', '')
  );
  if (authErr || !user) return new Response(JSON.stringify({ error: 'invalid token' }), { status: 401, headers: cors });

  const userId = user.id;

  // Write in the language the app is showing; fall back to the saved profile, then Arabic.
  const body = await req.json().catch(() => null);
  let language: unknown = body?.language;
  if (language !== 'ar' && language !== 'en') {
    const { data: profile } = await supabase.from('profiles').select('app_language').eq('user_id', userId).maybeSingle();
    language = profile?.app_language;
  }
  const lang: 'ar' | 'en' = language === 'en' ? 'en' : 'ar';
  const langName = lang === 'en' ? 'English' : 'Arabic';

  const rl = await checkAndIncrementRateLimit(supabase, userId, 'generate-recommendations', 10);
  if (rl.limited) {
    return new Response(JSON.stringify({ error: 'rate_limited', resets_at: rl.resetsAt }), {
      status: 429, headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const weekStart = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);

  // ── Gather context in parallel ───────────────────────────────────────────────
  const [
    memoryRes, moodRes, tasksRes, habitsRes, habitLogsRes,
    finRes, goalsRes, portfolioRes,
  ] = await Promise.all([
    supabase.from('user_memories').select('category,content,importance').eq('user_id', userId).order('importance', { ascending: false }).limit(20),
    supabase.from('mood_logs').select('mood_score,mood_label,note,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(14),
    supabase.from('tasks').select('title,priority,status,due_date').eq('user_id', userId).not('status', 'in', '(completed,cancelled)').order('due_date').limit(10),
    supabase.from('habits').select('id,name,frequency,is_active').eq('user_id', userId).eq('is_active', true).limit(10),
    supabase.from('habit_logs').select('habit_id,date').eq('user_id', userId).gte('date', weekStart),
    FINANCE_ENABLED ? supabase.from('financial_data').select('type,amount,currency,category,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
    FINANCE_ENABLED ? supabase.from('goals').select('title,target_amount,saved_amount,target_date,status').eq('user_id', userId).eq('status','open').limit(5) : Promise.resolve({ data: [] }),
    FINANCE_ENABLED ? supabase.from('portfolio_holdings').select('symbol,name,asset_type,quantity,avg_price,current_price').eq('user_id', userId).limit(15) : Promise.resolve({ data: [] }),
  ]);

  // A failed lookup must not read as "the user has no data".
  const lookups = { memories: memoryRes, moods: moodRes, tasks: tasksRes, habits: habitsRes, habit_logs: habitLogsRes };
  for (const [name, res] of Object.entries(lookups)) {
    if (res.error) {
      console.error(`recommendations: ${name} lookup failed`, res.error.message);
      return new Response(JSON.stringify({ error: 'context_unavailable' }), {
        status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
  }

  // ── Summarise financials (no advice — facts only) ────────────────────────────
  const txns = finRes.data ?? [];
  const income = txns.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount ?? 0), 0);
  const expenses = txns.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount ?? 0), 0);
  const savings = txns.filter(t => t.type === 'savings').reduce((s, t) => s + (t.amount ?? 0), 0);
  const catBreakdown: Record<string, number> = {};
  txns.filter(t => t.type === 'expense').forEach(t => {
    catBreakdown[t.category ?? 'other'] = (catBreakdown[t.category ?? 'other'] ?? 0) + t.amount;
  });
  const topCats = Object.entries(catBreakdown).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const portfolio = portfolioRes.data ?? [];
  const portfolioValue = portfolio.reduce((s, h) => s + (h.quantity ?? 0) * (h.current_price ?? h.avg_price ?? 0), 0);
  const portfolioCost  = portfolio.reduce((s, h) => s + (h.quantity ?? 0) * (h.avg_price ?? 0), 0);

  // ── Mood trend ───────────────────────────────────────────────────────────────
  const moods = moodRes.data ?? [];
  const avgMood = moods.length ? (moods.reduce((s, m) => s + (m.mood_score ?? 5), 0) / moods.length).toFixed(1) : null;
  const moodTrend = moods.length >= 2
    ? (moods[0].mood_score > moods[moods.length - 1].mood_score ? 'improving' : moods[0].mood_score < moods[moods.length - 1].mood_score ? 'declining' : 'stable')
    : 'unknown';

  const habits = (habitsRes.data ?? []).map(h => ({
    name: h.name,
    frequency: h.frequency,
    days_done_last_7: new Set((habitLogsRes.data ?? []).filter(l => l.habit_id === h.id).map(l => l.date)).size,
  }));

  const context = {
    today: new Date().toISOString().slice(0, 10),
    memory: (memoryRes.data ?? []).filter((m: any) => FINANCE_ENABLED || !isFinanceLabel(m.category)),
    mood: { total_logs: moods.length, entries: moods.slice(0, 7), avg: avgMood, trend: moodTrend },
    tasks: tasksRes.data ?? [],
    habits,
    // Finance is parked for the release (see _shared/finance-scope.ts)
    ...(FINANCE_ENABLED ? {
      financial: {
        summary: { income, expenses, savings, net: income - expenses },
        top_expense_categories: topCats,
        recent_count: txns.length,
      },
      goals: goalsRes.data ?? [],
      portfolio: {
        holdings_count: portfolio.length,
        asset_types: [...new Set(portfolio.map(h => h.asset_type))],
        total_value: Math.round(portfolioValue),
        total_cost: Math.round(portfolioCost),
        pnl_pct: portfolioCost > 0 ? (((portfolioValue - portfolioCost) / portfolioCost) * 100).toFixed(1) : null,
      },
    } : {}),
  };

  // ── Call Claude ──────────────────────────────────────────────────────────────
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return new Response(JSON.stringify({ error: 'no api key' }), { status: 500, headers: cors });

  const systemPrompt = `You are JOOD AI's recommendation engine. Generate 6–9 personalized recommendations for this user based on their real data. Write every title, body and cta_label in ${langName}.

Rules:
- Output ONLY a JSON array, no markdown, no explanation.
- Each item: { "kind": "${FINANCE_ENABLED ? 'finance|' : ''}health|planning|spiritual|mood", "title": "short ${langName} title ≤ 8 words", "body": "1–2 ${langName} sentences with a specific insight or gentle nudge", "cta_label": "${langName} button label ≤ 4 words or null", "cta_target": "${FINANCE_ENABLED ? 'financial|' : ''}planning|chat|null", "confidence": 0.0–1.0, "priority": 1–10 }
${FINANCE_ENABLED ? `- finance: ONLY generate if finance.transactions_count > 0 OR portfolio.holdings_count > 0. If both are 0, skip finance entirely. Never invent numbers.
` : `- Do NOT generate finance recommendations: money, spending, savings, goals and investments are out of scope for this version.\n`}- health/mood: ONLY generate if mood.total_logs > 0. If no logs, skip.
- planning: based on overdue tasks, upcoming deadlines, and habits' days_done_last_7.
- spiritual: based on memory/preferences about religious practice.
- Higher priority (8–10) for time-sensitive or high-importance items.
- Confidence reflects how much data supports the recommendation.
- Generate at least 1 recommendation per category IF AND ONLY IF real data exists for it.
- The user's own data may be in another language. Still write in ${langName}; keep names and quoted task titles as they are.
- CRITICAL: Do not invent numbers, amounts, or events. If a field is 0 or null, treat that category as empty.`;

  const userPrompt = `User context (JSON):\n${JSON.stringify(context, null, 2)}\n\nGenerate recommendations now.`;

  let recs: Array<{
    kind: string; title: string; body: string;
    cta_label: string | null; cta_target: string | null;
    confidence: number; priority: number;
  }> = [];

  try {
    const resp = await fetch(ANTHROPIC_API, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1500,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    const json = await resp.json();
    // An API error has no content; it must not pass as "nothing to recommend".
    if (!resp.ok) throw new Error(`Claude API ${resp.status}: ${json?.error?.type ?? 'unknown'}`);
    const raw = json.content?.[0]?.text ?? '[]';
    const cleaned = raw.replace(/```json|```/g, '').trim();
    recs = JSON.parse(cleaned);
    if (!Array.isArray(recs)) recs = [];
    if (!FINANCE_ENABLED) recs = recs.filter(r => !isFinanceLabel(r.kind) && !isFinanceLabel(r.cta_target));
  } catch (e) {
    console.error('Claude parse error', e);
    return new Response(JSON.stringify({ error: 'generation_failed' }), { status: 500, headers: cors });
  }

  // Too little data to personalize yet: offer honest first steps instead of an empty page.
  if (recs.length === 0) recs = starterTips(lang, { moods: moods.length, tasks: tasksRes.data?.length ?? 0, habits: habits.length });

  const rows = recs.map(r => {
    const kind = r.kind ?? 'planning';
    return {
      user_id: userId,
      scope: kind,  // required not-null column
      kind,
      title: r.title ?? '',
      body: r.body ?? null,
      cta_label: r.cta_label ?? null,
      cta_target: r.cta_target ?? null,
      confidence: Math.min(1, Math.max(0, r.confidence ?? 0.7)),
      priority: Math.min(10, Math.max(1, Math.round(r.priority ?? 5))),
      signals: { language: lang },
    };
  });

  // Replace the previous active batch only when a non-empty new batch exists.
  // Keeping multiple active generations produced duplicate and stale advice.
  if (rows.length > 0) {
    // Save the new batch first, so a failed save never leaves the user with nothing.
    const { data: saved, error: saveErr } = await supabase.from('ai_recommendations').insert(rows).select('id');
    if (saveErr || !saved?.length) {
      console.error('recommendations: save failed', saveErr?.message);
      return new Response(JSON.stringify({ error: 'save_failed' }), {
        status: 500, headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
    await supabase.from('ai_recommendations')
      .delete()
      .eq('user_id', userId)
      .is('dismissed_at', null)
      .not('id', 'in', `(${saved.map(r => r.id).join(',')})`);
  }

  return new Response(JSON.stringify({ generated: rows.length }), {
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
