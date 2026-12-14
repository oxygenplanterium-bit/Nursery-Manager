// Lets the owner set a new password for a login (Team tab > Logins > Set Password).
// Keep "Verify JWT" ON for this function. Only the owner's account may use it.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const OWNER = (Deno.env.get("OWNER_EMAIL") ?? "oxygenplanterium@gmail.com").toLowerCase();
const admin = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const out = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer /i, "");
    const who = await admin.auth.getUser(jwt);
    const email = (who.data.user?.email || "").toLowerCase();
    if (who.error || email !== OWNER) return out({ error: "Only the owner can do this." }, 403);
    const { uid, password } = await req.json();
    if (typeof uid !== "string" || !/^[0-9a-f-]{36}$/i.test(uid)) return out({ error: "Bad user." }, 400);
    if (typeof password !== "string" || password.length < 6) return out({ error: "The password needs at least 6 characters." }, 400);
    if (uid === who.data.user!.id) return out({ error: "Change your own password with Forgot password." }, 400);
    const r = await admin.auth.admin.updateUserById(uid, { password });
    if (r.error) return out({ error: r.error.message }, 400);
    return out({ ok: true });
  } catch (e) {
    return out({ error: String(e) }, 500);
  }
});
