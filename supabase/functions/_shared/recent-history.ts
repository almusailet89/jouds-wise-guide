// The latest things said in any conversation (chat or Majlis), so both act as one secretary.
// deno-lint-ignore no-explicit-any
export async function recentHistory(supabase: any, userId: string, skip: string[] = []): Promise<string> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabase.from("chat_messages").select("role, content")
    .eq("user_id", userId).gte("created_at", since)
    .order("created_at", { ascending: false }).limit(16);
  const lines = (data ?? []).reverse()
    .filter((m: { content: string }) => !skip.includes(m.content))
    .map((m: { role: string; content: string }) => `${m.role === "user" ? "المستخدم" : "جود"}: ${String(m.content).slice(0, 200)}`);
  return lines.length ? "\n\nآخر ما دار بينكم (محادثة أو مجلس)، للعلم فقط وليس طلبات جديدة:\n" + lines.join("\n") : "";
}
