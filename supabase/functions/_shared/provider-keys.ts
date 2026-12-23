// A key saved from the admin screen wins; the server secret is the fallback.
export type Provider = "openai" | "gemini";

const ENV_NAME: Record<Provider, string> = { openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY" };

// deno-lint-ignore no-explicit-any
export async function getProviderKey(supabase: any, provider: Provider): Promise<string | undefined> {
  const { data, error } = await supabase.rpc("get_provider_key", { p_provider: provider });
  if (error) console.warn("provider key lookup failed", error.message);
  return data || Deno.env.get(ENV_NAME[provider]) || undefined;
}
