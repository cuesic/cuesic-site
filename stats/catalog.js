// Website analytics: every name that can be counted. The browser script
// (client.js) and the server (functions/stats/event.js) both use this file, so
// nothing outside these lists is ever stored. Plain data and pure functions.
//
// This is the WEBSITE's analytics only. It shares nothing with the app's
// (PostHog, ad_events). The portal's labels for these names are in
// cuesic-admin src/lib/websiteAnalytics.ts. Never rename or reuse an ID: past
// counts are stored under it. Moving or rewording a link keeps its ID.

// What goes after ?from= in each account's bio. At most 30 characters, as
// they double as Apple campaign names.
export const BIO_TAGS = {
  "ig-cuesicmusic": "Instagram bio @cuesicmusic",
  "tt-cuesic": "TikTok bio @cuesic",
  "yt-cuesicmusic": "YouTube @CuesicMusic",
  "th-cuesicmusic": "Threads bio @cuesicmusic",
  "li-cuesic": "LinkedIn Cuesic Entertainment",
  "ig-thecuesicapp": "Instagram bio @thecuesicapp",
  "tt-thecuesicapp": "TikTok bio @thecuesicapp",
  "yt-cuesicapp": "YouTube @cuesicapp",
  "th-thecuesicapp": "Threads bio @thecuesicapp",
};

// Where an untagged visit came from, guessed from the referring site. Kept
// apart from the bios: a post, a DM and a bio look the same here. Matches the
// domain and its subdomains, plus Android app names.
const REFERRERS = {
  "ref-instagram": ["instagram.com", "com.instagram.android"],
  "ref-tiktok": ["tiktok.com", "com.zhiliaoapp.musically"],
  "ref-youtube": ["youtube.com", "youtu.be", "com.google.android.youtube"],
  "ref-threads": ["threads.com", "threads.net", "com.instagram.barcelona"],
  "ref-linkedin": ["linkedin.com", "lnkd.in", "com.linkedin.android"],
  "ref-facebook": ["facebook.com", "fb.com", "com.facebook.katana"],
  "ref-x": ["x.com", "twitter.com", "t.co", "com.twitter.android"],
  "ref-reddit": ["reddit.com", "com.reddit.frontpage"],
  "ref-search": ["bing.com", "duckduckgo.com", "yahoo.com", "ecosia.org", "com.google.android.googlequicksearchbox"],
};
const GOOGLE = /^(?:www\.)?google\.(?:com|[a-z]{2}|com?\.[a-z]{2})$/;

/** Every source that can be stored. */
export const SOURCES = Object.fromEntries(
  [...Object.keys(BIO_TAGS), ...Object.keys(REFERRERS), "ref-other", "direct"].map((id) => [id, true]),
);

const SOCIAL = ["instagram-cuesic", "tiktok-cuesic", "linkedin-cuesic"];

/** An App Store button tapped inside TikTok on iPhone or iPad, where it may not open. Not in the HTML: client.js swaps it in. */
export const TIKTOK_APP_STORE = "app-store-tiktok";

/** Each counted page: its path (without .html or a trailing slash) and its link IDs. */
export const PAGES = {
  links: { path: "/links", links: ["app-store", TIKTOK_APP_STORE, "spotify", "instagram-cuesic", "tiktok-cuesic", "youtube-cuesic", "threads-cuesic",
    "linkedin-cuesic", "website", "email-partnership", "footer-website", "soundcloud"] },
  applinks: { path: "/applinks", links: ["app-store", TIKTOK_APP_STORE, "instagram-app", "tiktok-app", "youtube-app", "threads-app",
    "email-partnership", "email-app", "reviews", "footer-app-page"] },
  home: { path: "/", links: ["app-store-nav", "app-store", "learn-more", "spotify", "card-app", "card-entertainment", "card-av", "event-ticket"] },
  app: { path: "/app", links: ["app-store-nav", "app-store", "review-card", "reviews", "email-partnership", "email-app", ...SOCIAL] },
  entertainment: { path: "/entertainment", links: ["app-store-nav", "email-entertainment", "event-ticket", ...SOCIAL] },
  av: { path: "/av", links: ["app-store-nav", "email-av", "instagram-av", "facebook-av", "linkedin-cuesic"] },
  privacy: { path: "/privacy", links: ["app-store-nav"] },
  terms: { path: "/terms", links: ["app-store-nav"] },
  "app-privacy": { path: "/app-privacy", links: ["app-store-nav"] },
  "app-terms": { path: "/app-terms", links: ["app-store-nav"] },
};

/** Apple's provider token (pt) from App Store Connect. Not a secret. Empty: App Store links are left alone. */
export const APPLE_PROVIDER_TOKEN = "";

/** The counted page at a path, or null. /e, /j, /open and /unsubscribe are never counted. */
export function pageForPath(pathname) {
  const path = pathname.replace(/\/index(?:\.html)?$/, "/").replace(/\.html$/, "").replace(/(.)\/$/, "$1");
  return Object.keys(PAGES).find((id) => PAGES[id].path === path) ?? null;
}

export function referrerSource(host) {
  if (!host) return "direct";
  const h = String(host).toLowerCase();
  if (GOOGLE.test(h)) return "ref-search";
  for (const [id, domains] of Object.entries(REFERRERS)) {
    if (domains.some((d) => h === d || h.endsWith(`.${d}`))) return id;
  }
  return "ref-other";
}

/**
 * The stored source. A bio tag wins. `internal` is a move from another counted
 * page of ours, where a carried referrer guess is also believed; an outside
 * link can't claim one. An unknown tag is ignored.
 */
export function resolveSource({ from, ref, internal = false } = {}) {
  if (from && Object.hasOwn(BIO_TAGS, from)) return from;
  if (internal) return from && Object.hasOwn(SOURCES, from) ? from : "direct";
  return referrerSource(ref);
}

/** What ?from= should say on a link to our next page; null leaves it alone. */
export function carriedSource(source) {
  return source === "direct" ? null : source;
}

/** An App Store link with Apple's campaign fields, once there is a provider token. */
export function appStoreUrl(href, source, token = APPLE_PROVIDER_TOKEN) {
  if (!token) return href;
  const url = new URL(href);
  if (url.hostname !== "apps.apple.com") return href;
  url.searchParams.set("pt", token);
  url.searchParams.set("ct", source);
  url.searchParams.set("mt", "8");
  return url.toString();
}
