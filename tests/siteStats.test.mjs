// Run: node --test tests/siteStats.test.mjs (Node 22+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TIKTOK_APP_STORE, APPLE_PROVIDER_TOKEN, BIO_TAGS, PAGES, SOURCES, appStoreUrl, carriedSource, pageForPath, referrerSource, resolveSource } from "../stats/catalog.js";
import { MAX_BODY_BYTES, isBot, optedOut, parseEvent } from "../functions/_lib/siteStats.js";
import { onRequest } from "../functions/stats/event.js";
import { inTikTok } from "../tiktok/detect.js";
import { SCRIPTS, scriptVersion, stamped } from "../tools/script-version.mjs";

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 350.0";
const ENV = { SUPABASE_URL: "https://x.supabase.co/", SUPABASE_ANON_KEY: "anon", WEBSITE_STATS_SECRET: "s3cret" };
const VIEW = { k: "view", p: "links", from: "ig-cuesicmusic", visit: true };

function request(body, { method = "POST", url = "https://cuesic.com/stats/event", headers = {} } = {}) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", Origin: "https://cuesic.com", "User-Agent": UA, ...headers },
    body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

/** Runs the Function with Supabase replaced; returns the status and every call it made. */
async function send(req, env = ENV, reply = async () => new Response("null")) {
  const calls = [];
  const waits = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return reply(); };
  try {
    const res = await onRequest({ request: req, env, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
    return { status: res.status, calls };
  } finally { globalThis.fetch = real; }
}

// ---------- sources ----------

test("each account's bio has its own tag, short enough for an Apple campaign name", () => {
  assert.deepEqual(Object.keys(BIO_TAGS).sort(), [
    "ig-cuesicmusic", "ig-thecuesicapp", "li-cuesic", "th-cuesicmusic", "th-thecuesicapp",
    "tt-cuesic", "tt-thecuesicapp", "yt-cuesicapp", "yt-cuesicmusic"]);
  for (const id of Object.keys(SOURCES)) assert.match(id, /^[a-z0-9-]{1,30}$/);
});

test("a bio tag wins; the same network's referrer is a separate source", () => {
  assert.equal(resolveSource({ from: "ig-cuesicmusic", ref: "l.instagram.com" }), "ig-cuesicmusic");
  assert.equal(resolveSource({ from: "ig-thecuesicapp" }), "ig-thecuesicapp"); // the referrer was dropped
  assert.equal(resolveSource({ ref: "l.instagram.com" }), "ref-instagram");
});

test("no tag or an unknown tag falls back to a coarse referrer, never the text sent", () => {
  assert.equal(resolveSource({}), "direct");
  assert.equal(resolveSource({ from: "someone@example.com" }), "direct");
  assert.equal(resolveSource({ from: "made-up", ref: "www.tiktok.com" }), "ref-tiktok");
  assert.equal(resolveSource({ ref: "private.example.com" }), "ref-other");
  for (const [host, id] of [["youtu.be", "ref-youtube"], ["l.threads.com", "ref-threads"], ["threads.net", "ref-threads"],
    ["lnkd.in", "ref-linkedin"], ["m.facebook.com", "ref-facebook"], ["t.co", "ref-x"], ["www.google.co.uk", "ref-search"],
    ["duckduckgo.com", "ref-search"], ["com.instagram.android", "ref-instagram"]]) assert.equal(referrerSource(host), id, host);
  // Look-alikes are not the real network.
  assert.equal(referrerSource("notinstagram.com"), "ref-other");
  assert.equal(referrerSource("instagram.com.evil.example"), "ref-other");
  assert.equal(referrerSource("google.evil.example"), "ref-other");
  assert.equal(referrerSource("constructor"), "ref-other");
  assert.equal(resolveSource({ from: "constructor" }), "direct");
});

test("a referrer guess can be carried between our pages, but not claimed by an outside link", () => {
  assert.equal(resolveSource({ from: "ref-google", internal: true }), "direct");
  assert.equal(resolveSource({ from: "ref-search", internal: true }), "ref-search");
  assert.equal(resolveSource({ from: "ref-search", internal: false }), "direct");
  assert.equal(carriedSource("direct"), null);
  assert.equal(carriedSource("ig-cuesicmusic"), "ig-cuesicmusic");
});

test("paths map to pages however Pages spells them; private routes never do", () => {
  for (const [path, page] of [["/", "home"], ["/index.html", "home"], ["/links", "links"], ["/links/", "links"], ["/applinks/index.html", "applinks"],
    ["/app", "app"], ["/app/", "app"], ["/app.html", "app"], ["/av", "av"], ["/app-privacy.html", "app-privacy"]]) assert.equal(pageForPath(path), page, path);
  for (const path of ["/e/", "/e/123", "/j/", "/j/CODE", "/open/", "/unsubscribe/", "/nope", "/constructor"]) assert.equal(pageForPath(path), null, path);
});

test("App Store links stay as they are until there is a provider token", () => {
  const url = "https://apps.apple.com/us/app/cuesic-rave-edm-events/id6783059635?see-all=reviews";
  assert.equal(APPLE_PROVIDER_TOKEN, "");
  assert.equal(appStoreUrl(url, "ig-cuesicmusic"), url);
  const u = new URL(appStoreUrl(url, "ig-cuesicmusic", "12345"));
  assert.deepEqual([...u.searchParams], [["see-all", "reviews"], ["pt", "12345"], ["ct", "ig-cuesicmusic"], ["mt", "8"]]);
  assert.equal(appStoreUrl("https://example.com/", "direct", "12345"), "https://example.com/");
});

// ---------- the pages ----------

const FILES = { home: ["index.html"], links: ["links/index.html"], applinks: ["applinks/index.html"], app: ["app.html", "app/index.html"],
  entertainment: ["entertainment.html"], av: ["av.html"], privacy: ["privacy.html"], terms: ["terms.html"],
  "app-privacy": ["app-privacy.html"], "app-terms": ["app-terms.html"] };
const html = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const ids = (f) => [...new Set([...html(f).matchAll(/data-stat="([^"]+)"/g)].map((m) => m[1]))].sort();

test("every page loads the script once, and its link IDs are exactly the allowlist", () => {
  assert.deepEqual(Object.keys(FILES).sort(), Object.keys(PAGES).sort());
  for (const [page, files] of Object.entries(FILES)) for (const f of files) {
    assert.equal(html(f).split(`<script type="module" src="/stats/client.js?v=${scriptVersion()}"></script>`).length, 2, f);
    assert.deepEqual(ids(f), PAGES[page].links.filter((l) => l !== TIKTOK_APP_STORE).sort(), f);
  }
});

test("every outside link or email on a counted page has an ID", () => {
  for (const f of Object.values(FILES).flat()) {
    const live = html(f).replace(/<!--[\s\S]*?-->/g, "");
    for (const [tag] of live.matchAll(/<a\s[^>]*href="(?:https?:|mailto:)[^>]*>/g)) assert.match(tag, /data-stat="/, `${f}: ${tag}`);
  }
});

test("pages with private links in their address never load it", () => {
  for (const f of ["e/index.html", "j/index.html", "open/index.html", "404.html", "functions/_lib/unsubscribe.js"]) assert.doesNotMatch(html(f), /stats\/client/);
});

// ---------- what the server accepts ----------

test("only known pages, links and event kinds; everything else is refused", () => {
  assert.deepEqual(parseEvent(VIEW), { kind: "view", page: "links", link: null, source: "ig-cuesicmusic", visit: true, first: false, firstOnLink: false });
  assert.deepEqual(parseEvent({ k: "click", p: "links", l: "spotify", ref: "l.instagram.com", first: true, firstLink: true, visit: true }),
    { kind: "click", page: "links", link: "spotify", source: "ref-instagram", visit: false, first: true, firstOnLink: true });
  for (const bad of [null, [], "x", 1, {}, { k: "view" }, { k: "view", p: "e" }, { k: "view", p: "constructor" }, { k: "buy", p: "links" },
    { k: "click", p: "links" }, { k: "click", p: "links", l: "toString" }, { k: "click", p: "home", l: "instagram-app" },
    { k: "view", p: ["links"] }, { k: "view", p: "links", from: {} }, { k: "view", p: "links", ref: 5 }, { k: "view", p: "links", ref: "a".repeat(300) },
    { k: "view", p: "links", visit: "yes" }]) assert.equal(parseEvent(bad), null, JSON.stringify(bad));
  // First on a link implies first on the page view is the client's to say, but
  // an internal page can't also start a visit.
  assert.equal(parseEvent({ ...VIEW, internal: true }).visit, false);
});

test("a good event is saved once, with names only: no IP, user agent, referrer or address", async () => {
  const req = request({ ...VIEW, from: "nope", ref: "private.example.com", extra: "a@b.c" },
    { headers: { "CF-Connecting-IP": "203.0.113.9", Referer: "https://cuesic.com/links/?from=nope&token=abc" } });
  const { status, calls } = await send(req);
  assert.equal(status, 204);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://x.supabase.co/rest/v1/rpc/record_website_event");
  assert.deepEqual(calls[0].body, { p_secret: "s3cret", p_kind: "view", p_page: "links", p_link: null, p_source: "ref-other",
    p_visit: true, p_first: false, p_first_on_link: false });
  const sent = JSON.stringify(calls[0]);
  for (const secretish of ["203.0.113.9", "Instagram 350", "private.example", "a@b.c", "token=abc"]) assert.ok(!sent.includes(secretish), secretish);
});

test("wrong method, host, origin, type or size is refused and never saved", async () => {
  const cases = [
    [request(null, { method: "GET" }), 405],
    [request(VIEW, { method: "POST", url: "https://abc.cuesic-site.pages.dev/stats/event" }), 403],
    [request(VIEW, { url: "http://localhost:8788/stats/event", headers: { Origin: "http://localhost:8788" } }), 403],
    [request(VIEW, { headers: { Origin: "https://evil.example" } }), 403],
    [request(VIEW, { headers: { Origin: "null" } }), 403],
    [request(VIEW, { headers: { "Sec-Fetch-Site": "cross-site" } }), 403],
    [request(VIEW, { headers: { "Content-Type": "text/plain" } }), 415],
    [request("x".repeat(MAX_BODY_BYTES + 1)), 413],
    [request("{not json"), 400],
    [request({ k: "view", p: "e" }), 400],
  ];
  for (const [req, expected] of cases) {
    const { status, calls } = await send(req);
    assert.equal(status, expected);
    assert.equal(calls.length, 0);
  }
  const noOrigin = new Request("https://cuesic.com/stats/event", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify(VIEW) });
  assert.equal((await send(noOrigin)).status, 403);
});

test("a body with no length, or a wrong one, still can't go over the limit", async () => {
  let pulls = 0;
  const body = new ReadableStream({ pull(c) { pulls++; if (pulls > 1000) c.close(); else c.enqueue(new Uint8Array(256)); } });
  const req = new Request("https://cuesic.com/stats/event", { method: "POST", duplex: "half", body,
    headers: { "Content-Type": "application/json", Origin: "https://cuesic.com", "User-Agent": UA } });
  assert.equal((await send(req)).status, 413);
  assert.ok(pulls < 20);
});

test("Global Privacy Control, Do Not Track and bots are answered but never saved", async () => {
  for (const headers of [{ "Sec-GPC": "1" }, { DNT: "1" }, { "User-Agent": "" }, { "User-Agent": "Googlebot/2.1" },
    { "User-Agent": "facebookexternalhit/1.1" }, { "User-Agent": "Mozilla/5.0 HeadlessChrome/130" }, { "User-Agent": "curl/8" }]) {
    const { status, calls } = await send(request(VIEW, { headers }));
    assert.equal(status, 204);
    assert.equal(calls.length, 0, JSON.stringify(headers));
  }
  assert.equal(isBot(UA), false);
  assert.equal(optedOut(new Headers({ DNT: "0" })), false);
  const verified = request(VIEW);
  Object.defineProperty(verified, "cf", { value: { verifiedBotCategory: "Search Engine Crawler" } });
  assert.equal((await send(verified)).calls.length, 0);
});

test("missing settings, or Supabase failing, slow or down: still 204, nothing thrown", async () => {
  for (const missing of Object.keys(ENV)) {
    const { status, calls } = await send(request(VIEW), { ...ENV, [missing]: undefined });
    assert.equal(status, 204);
    assert.equal(calls.length, 0);
  }
  const errors = [];
  const real = console.error;
  console.error = (...a) => errors.push(a.join(" "));
  try {
    assert.equal((await send(request(VIEW), ENV, async () => { throw new Error("down s3cret"); })).status, 204);
    assert.equal((await send(request(VIEW), ENV, async () => new Response("no", { status: 500 }))).status, 204);
  } finally { console.error = real; }
  assert.equal(errors.length, 2); // visible in Cloudflare's logs…
  assert.ok(!errors.join().includes("s3cret")); // …without the secret
});

test("the answer doesn't wait for the database", async () => {
  const real = globalThis.fetch;
  let finish;
  globalThis.fetch = () => new Promise((r) => { finish = () => r(new Response("null")); });
  const waits = [];
  try {
    const res = await onRequest({ request: request(VIEW), env: ENV, waitUntil: (p) => waits.push(p) });
    assert.equal(res.status, 204);
    finish();
    await Promise.all(waits);
  } finally { globalThis.fetch = real; }
});

test("the same request sent twice is counted twice: there is no ID to tell them apart", async () => {
  assert.equal((await send(request(VIEW))).calls.length + (await send(request(VIEW))).calls.length, 2);
});

test("every bio tag has a short link, with and without a slash, to its own page", () => {
  const rules = readFileSync(new URL("../_redirects", import.meta.url), "utf8")
    .split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
  const expected = Object.keys(BIO_TAGS).flatMap((tag) => {
    const [network, account] = tag.split("-");
    const isApp = account.endsWith("app");
    const short = `${isApp ? "/app" : ""}/${network}`;
    return [short, `${short}/`].map((from) => [from, `/${isApp ? "applinks" : "links"}/?from=${tag}`, "302"]);
  });
  // Cuesic AV is hidden (3 Dec 2026): its page goes to the home page.
  const hidden = ["/av", "/av/", "/av.html"].map((from) => [from, "/", "302"]);
  const bio = rules.filter(([, to]) => to !== "/");
  assert.deepEqual(rules.filter(([, to]) => to === "/").toSorted(), hidden.toSorted());
  assert.deepEqual(bio.toSorted(), expected.toSorted());
  for (const [from] of bio) assert.equal(pageForPath(from), null);
});

test("TikTok's browser is recognised on iPhone and iPad only; other apps and browsers never are", () => {
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
  for (const end of ["musical_ly_37.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en BytedanceWebview/d8a21c6", "trill_370100 BytedanceWebview/d8a21c6", "TikTok 41.0.0"])
    assert.equal(inTikTok(`${ios} ${end}`), true, end);
  for (const ua of [UA, ios, `${ios} Version/18.0 Safari/604.1`, "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36 musical_ly_2023 BytedanceWebview/d8a21c6", "", undefined])
    assert.equal(inTikTok(ua), false, String(ua));
});

test("the TikTok message is on the two bio pages only", () => {
  for (const [f, want] of [["links/index.html", 1], ["applinks/index.html", 1], ["index.html", 0], ["app/index.html", 0]])
    assert.equal(html(f).split(`src="/tiktok/help.js?v=${scriptVersion()}"`).length - 1, want, f);
});

test("an App Store tap inside TikTok is its own link, on the two bio pages only", () => {
  for (const p of ["links", "applinks"]) assert.equal(parseEvent({ k: "click", p, l: "app-store-tiktok" }).link, "app-store-tiktok");
  for (const p of ["home", "app"]) assert.equal(parseEvent({ k: "click", p, l: "app-store-tiktok" }), null);
});

test("pages and imports ask for the current script version (if not: node tools/script-version.mjs)", () => {
  assert.deepEqual(SCRIPTS, ["stats/catalog.js", "stats/client.js", "tiktok/detect.js", "tiktok/help.js"]);
  assert.deepEqual(stamped().filter((f) => f.now !== f.want).map((f) => f.file), []);
  for (const f of SCRIPTS) for (const [, from] of html(f).matchAll(/from "([^"]+)"|import\(/g)) assert.match(from ?? "", /\.js\?v=[0-9a-f]{8}$/, f);
});
