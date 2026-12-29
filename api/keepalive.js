// Vercel Serverless Function + Cron Target: /api/keepalive
// Sends a lightweight read query to Supabase once per day so the free-tier
// Supabase project stays active and never auto-pauses due to inactivity.

const DEFAULT_SUPABASE_URL = "https://hplfynwisqujtiilmgyl.supabase.co";
const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_uUCWZo3DBX7WC4c2yu9a1w_HwEZkPvr";

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    // Lightweight PostgREST ping against analytics_events (counts as DB activity on Supabase)
    const response = await fetch(`${supabaseUrl}/rest/v1/analytics_events?select=id&limit=1`, {
      method: "GET",
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      signal: controller.signal,
    });

    clearTimeout(timeout);

    return res.status(200).json({
      ok: response.ok,
      supabaseStatus: response.status,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : "Failed to ping Supabase",
      timestamp: new Date().toISOString(),
    });
  }
}
