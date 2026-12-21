import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";

// 2026-12-21 security hardening: signed-in users only; inputs validated; the shared
// cache is keyed by city AND rounded coordinates, so a caller can no longer plant
// wrong times under another city's name.

const CITY_RE = /^[a-z\u0600-\u06ff\s-]{1,40}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const bad = (msg: string, status = 400) => new Response(JSON.stringify({ error: msg }), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

  const user = await requireUser(req);
  if (!user) return bad("Authorization required", 401);

  try {
    const url = new URL(req.url);
    const lat  = Number(url.searchParams.get("lat")  ?? "24.7136"); // Riyadh default
    const lng  = Number(url.searchParams.get("lng")  ?? "46.6753");
    const city = (url.searchParams.get("city") ?? "riyadh").trim().toLowerCase();
    const date = url.searchParams.get("date") ?? new Date().toISOString().split("T")[0];

    if (!Number.isFinite(lat) || lat < -90 || lat > 90) return bad("invalid lat");
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) return bad("invalid lng");
    if (!CITY_RE.test(city)) return bad("invalid city");
    if (!DATE_RE.test(date)) return bad("invalid date");

    const cacheKey = `${city}@${lat.toFixed(2)},${lng.toFixed(2)}`;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: cached } = await supabase
      .from("prayer_times_cache")
      .select("*")
      .eq("city", cacheKey)
      .eq("date", date)
      .maybeSingle();

    if (cached) {
      return new Response(JSON.stringify({ ...cached, city }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const [y, m, d] = date.split("-");
    const res = await fetch(
      `https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lng))}&method=4`,
      { signal: AbortSignal.timeout(5000) },
    );
    const json = await res.json();
    const t = json?.data?.timings;

    if (!t) throw new Error("Failed to fetch prayer times");

    const row = { city: cacheKey, date, fajr: t.Fajr, dhuhr: t.Dhuhr, asr: t.Asr, maghrib: t.Maghrib, isha: t.Isha };

    await supabase.from("prayer_times_cache").upsert(row);

    return new Response(JSON.stringify({ ...row, city }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err) {
    console.error("prayer-times error:", err);
    return bad("Failed to fetch prayer times", 500);
  }
});
