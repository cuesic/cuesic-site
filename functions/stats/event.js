// POST cuesic.com/stats/event: adds one page view or link click to the
// WEBSITE's daily totals. Separate from the app's analytics in every way: its
// own private database schema (cuesic-admin db/088) and its own portal page.
//
// Only names from stats/catalog.js are passed on: page, link and source. No
// IP address, user agent, referrer or page address is stored or forwarded.
//
// Only https://cuesic.com counts; previews and localhost are refused. A script
// can fake every header checked here, so the database also stops at a daily
// limit, and a Cloudflare rate limiting rule on this path should slow floods.
//
// Config (Cloudflare Pages → Settings → Variables, Production ONLY):
// SUPABASE_URL and SUPABASE_ANON_KEY (already set for event previews), and
// WEBSITE_STATS_SECRET, an encrypted secret that matches Supabase Vault's
// website_stats_secret. Without all three nothing is counted: deleting
// WEBSITE_STATS_SECRET and redeploying is the off switch.

import { isBot, optedOut, parseEvent, readLimited } from "../_lib/siteStats.js";

const ORIGIN = "https://cuesic.com";
const TIMEOUT_MS = 3000;

const answer = (status, headers = {}) => new Response(null, { status, headers: { "Cache-Control": "no-store", ...headers } });

async function save(env, event) {
  try {
    const base = String(env.SUPABASE_URL).replace(/\/+$/, "");
    const res = await fetch(`${base}/rest/v1/rpc/record_website_event`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_secret: env.WEBSITE_STATS_SECRET,
        p_kind: event.kind,
        p_page: event.page,
        p_link: event.link,
        p_source: event.source,
        p_visit: event.visit,
        p_first: event.first,
        p_first_on_link: event.firstOnLink,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`website stats: not saved (${res.status})`);
  } catch (e) {
    console.error(`website stats: not saved (${e?.name ?? "error"})`);
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "POST") return answer(405, { Allow: "POST" });
  const site = request.headers.get("Sec-Fetch-Site");
  if (new URL(request.url).origin !== ORIGIN || request.headers.get("Origin") !== ORIGIN || (site && site !== "same-origin")) return answer(403);
  // JSON also means another site's page can't send this without a CORS check, which is never granted.
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") ?? "")) return answer(415);
  if (optedOut(request.headers) || isBot(request.headers.get("User-Agent")) || request.cf?.verifiedBotCategory) return answer(204);

  let event;
  try {
    const text = await readLimited(request);
    if (text === null) return answer(413);
    event = parseEvent(JSON.parse(text));
  } catch {
    return answer(400);
  }
  if (!event) return answer(400);

  // After answering, so the browser never waits for the database.
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.WEBSITE_STATS_SECRET) context.waitUntil(save(env, event));
  return answer(204);
}
