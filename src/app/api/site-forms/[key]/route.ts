import { createClient } from "@supabase/supabase-js";
import { formMailConfig, serverSupabase } from "@/server/config";
import { handleForm, sendWithResend, type FormTarget } from "@/server/publish/forms";

/** A message from a published site's form, mailed to the client. */
export async function POST(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const supabase = serverSupabase();
  const mail = formMailConfig();
  if (!supabase.ok || !mail.ok) return new Response("Not available.", { status: 503 });
  const db = createClient(supabase.url, supabase.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const form = await request.formData().catch(() => null);
  const take = async (key: string) => {
    const { data, error } = await db.rpc("take_form_send", { p_key: key });
    if (error) throw error;
    return (data as FormTarget | null) ?? null;
  };
  return handleForm((await params).key, form, {
    // Until the database has find_form_site (20261202000100), spam takes a send as it did before.
    find: async (key) => {
      const { data, error } = await db.rpc("find_form_site", { p_key: key });
      if (error) return take(key);
      return (data as Pick<FormTarget, "siteUrl"> | null) ?? null;
    },
    take,
    // Before that migration, take_form_send still counts the month itself and this call fails quietly; never both.
    counted: async (key) => {
      await db.rpc("count_form_sent", { p_key: key });
    },
    send: (message) => sendWithResend(mail.apiKey, mail.from, message),
  });
}
