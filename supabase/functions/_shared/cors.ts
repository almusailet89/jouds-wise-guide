// Origin allow-list for all edge functions. Reflects the requesting Origin back
// only when it's on the list — closing the previous "Access-Control-Allow-Origin: *"
// hole, which let any website call these functions using a leaked anon key.
//
// Override/extend via the ALLOWED_ORIGINS secret (comma-separated), e.g.:
//   supabase secrets set ALLOWED_ORIGINS=https://your-production-domain,http://localhost:8080
// Add your production domain to the ALLOWED_ORIGINS Supabase secret:
//   supabase secrets set ALLOWED_ORIGINS=https://your-app.vercel.app,https://yourdomain.com
const DEFAULT_ALLOWED_ORIGINS = [
  "https://almusailet89.github.io",
  "https://jouds-wise-guide.vercel.app",
  "http://localhost:3000",
  "http://localhost:4173",
  "http://localhost:5173",
  "http://localhost:8080",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:8083",
];

// JOOD's own Vercel project ("jouds-wise-guide-g3zu", team "jood-ai-project-s-projects"):
// production + every preview build of that project only. Added Dec 2026 because the
// live site's real address is jouds-wise-guide-g3zu.vercel.app, which the list above missed.
const PROJECT_VERCEL_ORIGIN =
  /^https:\/\/jouds-wise-guide-g3zu(-[a-z0-9-]+-jood-ai-project-s-projects|-jood-ai-project-s-projects)?\.vercel\.app$/;

function allowedOrigins(): string[] {
  const fromEnv = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // Env adds to the defaults instead of replacing them.
  return [...new Set([...fromEnv, ...DEFAULT_ALLOWED_ORIGINS])];
}

/** Build CORS headers scoped to the requesting Origin, if it's allow-listed. */
export function corsHeadersFor(req: Request): Record<string, string> {
  const allowed = allowedOrigins();
  const origin = req.headers.get("Origin") ?? "";
  const ok = allowed.includes(origin) || PROJECT_VERCEL_ORIGIN.test(origin);
  const allowOrigin = ok ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}
