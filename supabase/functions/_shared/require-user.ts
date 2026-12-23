import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

/** True only for a signed-in user. The public anon key also passes verify_jwt, so that alone is not enough. */
export async function isSignedIn(req: Request): Promise<boolean> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
  if (!token) return false;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } },
  );
  const { data } = await supabase.auth.getUser(token);
  return !!data?.user;
}
