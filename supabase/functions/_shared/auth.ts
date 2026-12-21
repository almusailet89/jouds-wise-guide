import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

// Added 2026-12-21 (security hardening): resolves the signed-in user from the
// Authorization header. The public anon key is a valid JWT but has no user, so it
// returns null here. Callers must reply 401 when this returns null.
export async function requireUser(req: Request): Promise<{ id: string } | null> {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const { data } = await supabase.auth.getUser(token);
    return data?.user ? { id: data.user.id } : null;
  } catch {
    return null;
  }
}
