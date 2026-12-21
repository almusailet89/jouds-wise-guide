import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";
import { checkAndIncrementRateLimit } from "../_shared/rate-limit.ts";

// Ameera Al-Taweel voice profile
// Primary: Azure Neural ar-SA-ZariyahNeural
// Fallback: OpenAI TTS nova (English)
// 2026-12-21 security hardening: signed-in users only, 2000-character cap,
// text escaped before it goes into SSML, 120 requests per user per hour.

const MAX_CHARS = 2000;

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const user = await requireUser(req);
  if (!user) {
    return new Response(JSON.stringify({ error: "Authorization required" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const { text, emotion = "neutral", language = "ar" } = await req.json();

    if (!text || typeof text !== "string") return new Response(JSON.stringify({ error: "text is required" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    if (text.length > MAX_CHARS) return new Response(JSON.stringify({ error: `text is too long (max ${MAX_CHARS} characters)` }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const rl = await checkAndIncrementRateLimit(admin, user.id, "ameera-tts", 120);
    if (rl.limited) {
      return new Response(JSON.stringify({ error: "rate_limited", resets_at: rl.resetsAt }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const azureKey    = Deno.env.get("AZURE_SPEECH_KEY");
    const azureRegion = Deno.env.get("AZURE_SPEECH_REGION") ?? "uaenorth";

    const prosodyMap: Record<string, string> = {
      neutral:    'rate="0.95" pitch="+0st"',
      warm:       'rate="0.90" pitch="+1st"',
      confident:  'rate="1.00" pitch="-1st"',
      empathetic: 'rate="0.88" pitch="+2st"',
    };
    const prosody = prosodyMap[emotion] ?? prosodyMap.neutral;

    const voice = language === "ar" ? "ar-SA-ZariyahNeural" : "en-US-JennyNeural";

    const ssml = `
<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${language === "ar" ? "ar-SA" : "en-US"}">
  <voice name="${voice}">
    <prosody ${prosody}>
      ${escapeXml(text)}
    </prosody>
  </voice>
</speak>`.trim();

    if (azureKey) {
      const azureRes = await fetch(
        `https://${azureRegion}.tts.speech.microsoft.com/cognitiveservices/v1`,
        {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": azureKey,
            "Content-Type": "application/ssml+xml",
            "X-Microsoft-OutputFormat": "audio-16khz-128kbitrate-mono-mp3",
            "User-Agent": "JoodAI",
          },
          body: ssml,
        }
      );

      if (azureRes.ok) {
        const audio = await azureRes.arrayBuffer();
        return new Response(audio, {
          headers: {
            ...corsHeaders,
            "Content-Type": "audio/mpeg",
            "X-Voice": voice,
            "X-Engine": "azure-neural",
          },
        });
      }
    }

    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiKey) throw new Error("No TTS engine configured.");

    const openaiRes = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "tts-1",
        voice: "nova",
        input: text,
        speed: 0.95,
      }),
    });

    if (!openaiRes.ok) {
      const err = await openaiRes.text();
      console.error("OpenAI TTS error:", err);
      throw new Error("TTS failed");
    }

    const audio = await openaiRes.arrayBuffer();
    return new Response(audio, {
      headers: {
        ...corsHeaders,
        "Content-Type": "audio/mpeg",
        "X-Voice": "nova",
        "X-Engine": "openai-fallback",
      },
    });

  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
