import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.2'
import { corsHeadersFor } from "../_shared/cors.ts"
import { requireUser } from "../_shared/auth.ts"
import { checkAndIncrementRateLimit } from "../_shared/rate-limit.ts"

// 2026-12-21 security hardening: signed-in users only, 4000-character cap,
// voice allow-list, 120 requests per user per hour.
const MAX_CHARS = 4000
const VOICES = new Set(['nova', 'alloy', 'echo', 'fable', 'onyx', 'shimmer'])

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req)
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  const user = await requireUser(req)
  if (!user) {
    return new Response(JSON.stringify({ error: 'Authorization required' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  try {
    const { text, voice: requestedVoice = 'nova' } = await req.json()

    if (!text || typeof text !== 'string') {
      throw new Error('Text is required')
    }
    if (text.length > MAX_CHARS) {
      throw new Error(`Text is too long (max ${MAX_CHARS} characters)`)
    }
    const voice = VOICES.has(requestedVoice) ? requestedVoice : 'nova'

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { auth: { persistSession: false } },
    )
    const rl = await checkAndIncrementRateLimit(admin, user.id, 'text-to-speech', 120)
    if (rl.limited) {
      return new Response(JSON.stringify({ error: 'rate_limited', resets_at: rl.resetsAt }), {
        status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const openAIApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openAIApiKey) {
      throw new Error('OpenAI API key not configured');
    }

    const response = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openAIApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1-hd',
        input: text,
        voice: voice,
        response_format: 'mp3',
        speed: 1.0,
      }),
    })

    if (!response.ok) {
      const errorText = await response.text()
      console.error('OpenAI TTS API error:', response.status, response.statusText, errorText)
      throw new Error(`Failed to generate speech (${response.status})`)
    }

    const arrayBuffer = await response.arrayBuffer()
    const bytes = new Uint8Array(arrayBuffer)
    let binary = ''
    const chunk = 0x8000
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
    }
    const base64Audio = btoa(binary)

    return new Response(
      JSON.stringify({
        audioContent: base64Audio,
        voice: voice,
        text: text
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  } catch (error) {
    console.error('Error in text-to-speech function:', error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    )
  }
})
