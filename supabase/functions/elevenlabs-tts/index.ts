import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { checkAndIncrementRateLimit } from "../_shared/rate-limit.ts";

// Voice Profile: "Jood" — Saudi Executive AI Assistant
// 2026-12-21 security hardening: 300 calls per user per hour (voice mode sends
// one call per sentence); the caller can only pick the app's own voice or their
// own cloned voice; text is escaped before it goes into Azure SSML.

const DEFAULT_VOICE_ID = "rxI4CzWiL77Roff1cjW6"; // Jood custom clone voice
const HOURLY_LIMIT = 300;

const VOICE_SETTINGS: Record<string, {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
}> = {
  neutral:    { stability: 0.55, similarity_boost: 0.85, style: 0.40, use_speaker_boost: true },
  warm:       { stability: 0.48, similarity_boost: 0.82, style: 0.55, use_speaker_boost: true },
  confident:  { stability: 0.62, similarity_boost: 0.86, style: 0.30, use_speaker_boost: true },
  empathetic: { stability: 0.45, similarity_boost: 0.80, style: 0.58, use_speaker_boost: true },
  excited:    { stability: 0.42, similarity_boost: 0.82, style: 0.60, use_speaker_boost: true },
};

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function prepareTextForTTS(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g,    "$1")
    .replace(/`(.+?)`/g,      "$1")
    .replace(/#{1,6}\s/g,     "")
    .replace(/\[(.+?)\]\(.+?\)/g, "$1")
    .replace(/^[-•–*]\s+/gm, "")
    .replace(/^\d+\.\s+/gm,  "")
    .replace(/\n{2,}/g, "، ")
    .replace(/\n/g, " ")
    .replace(/\(.*?\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/(\d)\s*%/g, "$1 بالمئة")
    .replace(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*ر\.س/g, "$1 ريال")
    .replace(/SAR\s*(\d+)/gi, "$1 ريال")
    .trim()
    .slice(0, 500);
}

function enforceVoiceBrevity(text: string, voiceMode: boolean): string {
  if (!voiceMode) return prepareTextForTTS(text);
  const cleaned = prepareTextForTTS(text);
  if (cleaned.length <= 260) return cleaned;

  const sentences = cleaned.split(/[.،؟!]/);
  let result = "";
  for (const s of sentences) {
    const candidate = result ? `${result}. ${s.trim()}` : s.trim();
    if (candidate.length <= 260) result = candidate;
    else break;
  }
  return result || cleaned.slice(0, 220);
}

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Authorization required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: userData } = await supabaseClient.auth.getUser(token);
    if (!userData?.user) {
      return new Response(
        JSON.stringify({ error: "Invalid token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rl = await checkAndIncrementRateLimit(supabaseClient, userData.user.id, "elevenlabs-tts", HOURLY_LIMIT);
    if (rl.limited) {
      return new Response(JSON.stringify({ error: "rate_limited", resets_at: rl.resetsAt }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const {
      text,
      emotion = "neutral",
      voice_mode = false,
      language = "ar",
      voice_id,
    } = await req.json();

    if (!text || typeof text !== "string") {
      return new Response(JSON.stringify({ error: "text is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const elevenKey = Deno.env.get("ELEVENLABS_API_KEY");
    const appVoiceId = Deno.env.get("ELEVENLABS_VOICE_ID") ?? DEFAULT_VOICE_ID;

    // Only allow the app's own voice or this user's own cloned voice.
    let targetVoiceId = appVoiceId;
    if (voice_id && typeof voice_id === "string" && voice_id !== appVoiceId) {
      const { data: prof } = await supabaseClient
        .from("profiles")
        .select("voice_clone_id")
        .eq("user_id", userData.user.id)
        .maybeSingle();
      if (prof?.voice_clone_id && prof.voice_clone_id === voice_id) targetVoiceId = voice_id;
    }

    const settings = VOICE_SETTINGS[emotion] ?? VOICE_SETTINGS.neutral;
    const processedText = enforceVoiceBrevity(text, voice_mode);

    if (elevenKey) {
      const modelId   = voice_mode ? "eleven_turbo_v2_5" : "eleven_multilingual_v2";
      const outFormat = voice_mode ? "mp3_22050_32"       : "mp3_44100_128";

      const ttsTimeout = voice_mode ? 15000 : 30000;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ttsTimeout);

      let elevenRes: Response;
      try {
        elevenRes = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(targetVoiceId)}/stream`,
          {
            method: "POST",
            headers: {
              "xi-api-key":   elevenKey,
              "Content-Type": "application/json",
              "Accept":       "audio/mpeg",
            },
            body: JSON.stringify({
              text:           processedText,
              model_id:       modelId,
              voice_settings: settings,
              output_format:  outFormat,
            }),
            signal: controller.signal,
          }
        );
      } catch (_abortErr) {
        clearTimeout(timer);
        console.error(`ElevenLabs timeout after ${ttsTimeout}ms — falling back`);
        elevenRes = new Response(null, { status: 408 });
      }
      clearTimeout(timer);

      if (elevenRes.ok) {
        return new Response(elevenRes.body, {
          headers: {
            ...corsHeaders,
            "Content-Type":      "audio/mpeg",
            "X-Voice-Engine":    "elevenlabs-multilingual-v2",
            "X-Voice-ID":        targetVoiceId,
            "X-Emotion":         emotion,
            "X-Processed-Chars": String(processedText.length),
          },
        });
      }

      const errText = await elevenRes.text();
      console.error(`ElevenLabs error (${elevenRes.status}): ${errText} — falling back to Azure`);
    }

    const azureKey    = Deno.env.get("AZURE_SPEECH_KEY");
    const azureRegion = Deno.env.get("AZURE_SPEECH_REGION") ?? "uaenorth";

    if (azureKey) {
      const prosodyMap: Record<string, string> = {
        neutral:    'rate="0.95" pitch="+0st"',
        warm:       'rate="0.90" pitch="+1st"',
        confident:  'rate="1.00" pitch="-1st"',
        empathetic: 'rate="0.88" pitch="+2st"',
      };
      const prosody = prosodyMap[emotion] ?? prosodyMap.neutral;
      const voice   = language === "ar" ? "ar-SA-ZariyahNeural" : "en-US-JennyNeural";
      const lang    = language === "ar" ? "ar-SA" : "en-US";

      const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">
  <voice name="${voice}"><prosody ${prosody}>${escapeXml(processedText)}</prosody></voice>
</speak>`;

      const azureRes = await fetch(
        `https://${azureRegion}.tts.speech.microsoft.com/cognitiveservices/v1`,
        {
          method: "POST",
          headers: {
            "Ocp-Apim-Subscription-Key": azureKey,
            "Content-Type":              "application/ssml+xml",
            "X-Microsoft-OutputFormat":  "audio-16khz-128kbitrate-mono-mp3",
            "User-Agent":                "JoodAI",
          },
          body: ssml,
        }
      );

      if (azureRes.ok) {
        const audio = await azureRes.arrayBuffer();
        return new Response(audio, {
          headers: {
            ...corsHeaders,
            "Content-Type":   "audio/mpeg",
            "X-Voice-Engine": "azure-neural-fallback",
            "X-Voice-ID":     voice,
            "X-Emotion":      emotion,
          },
        });
      }
    }

    const openaiKey = Deno.env.get("OPENAI_API_KEY");
    if (!openaiKey) throw new Error("No TTS engine configured");

    const openaiRes = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${openaiKey}`,
        "Content-Type":  "application/json",
      },
      body: JSON.stringify({
        model: "tts-1-hd",
        voice: "nova",
        input: processedText,
        speed: 0.92,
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
        "Content-Type":   "audio/mpeg",
        "X-Voice-Engine": "openai-tts-hd-last-resort",
      },
    });

  } catch (err) {
    console.error("elevenlabs-tts error:", err);
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
