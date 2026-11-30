// Website analytics in the browser: one "view" per page load and one "click"
// per tap on a link with data-stat="<id>" (IDs: catalog.js). See
// functions/stats/event.js for what happens next.
//
// No cookies, storage, IDs or fingerprinting. What has been clicked is
// remembered in memory only, until the page is left. Nothing here delays or
// blocks a link: without this file the pages work exactly the same.
//
// After any change in stats/ or tiktok/, run: node tools/script-version.mjs
// When deploying, never open a new ?v= address until every page asks for it, or
// Cloudflare may keep the old file under it.
import { inTikTok } from "../tiktok/detect.js?v=3a910513";
import { PAGES, TIKTOK_APP_STORE, appStoreUrl, carriedSource, pageForPath, resolveSource } from "./catalog.js?v=3a910513";

const HOST = "cuesic.com"; // not localhost, previews or copies of the site
const REPEAT_MS = 1000; // a double tap is one click

const page = pageForPath(location.pathname);
const optedOut = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";

function start() {
  const params = new URLSearchParams(location.search);
  const tag = params.get("from");
  const from = tag && /^[a-z0-9-]{1,30}$/.test(tag) ? tag : undefined;

  // Only the referring site's name is ever sent, never its address. A move
  // from another counted page is the same visit. Coming from a shared-event,
  // invite or email page of ours, which aren't counted, starts one.
  let ref;
  let internal = false;
  try {
    const url = new URL(document.referrer);
    if (url.hostname === location.hostname) internal = pageForPath(url.pathname) !== null;
    else ref = url.hostname.slice(0, 100) || undefined;
  } catch { /* no referrer */ }

  const source = resolveSource({ from, ref, internal });
  // A reload, or Back to a page the browser didn't keep, is another page view, not another visit.
  const arrival = performance.getEntriesByType?.("navigation")[0]?.type ?? "navigate";
  // So is TikTok's "Open in browser" after the message from tiktok/help.js, which adds again=1.
  const visit = !internal && arrival === "navigate" && params.get("again") !== "1";
  const splitAppStore = inTikTok(navigator.userAgent) && PAGES[page].links.includes(TIKTOK_APP_STORE);

  const send = (event) => {
    try {
      const body = JSON.stringify({ ...event, p: page, from, ref, internal });
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon?.("/stats/event", blob)) return;
      fetch("/stats/event", { method: "POST", body, keepalive: true, credentials: "omit", headers: { "Content-Type": "application/json" } }).catch(() => {});
    } catch { /* counting must never get in the way */ }
  };

  // Seen, not just loaded: a tab opened in the background or prerendered counts once it's looked at.
  let viewed = false;
  const view = () => {
    if (viewed || document.visibilityState !== "visible" || document.prerendering) return;
    viewed = true;
    send({ k: "view", visit });
  };
  document.addEventListener("visibilitychange", view);
  document.addEventListener("prerenderingchange", view);
  view();

  const lastClick = new Map();
  const onClick = (e) => {
    try {
      if (e.type === "auxclick" && e.button !== 1) return; // middle click opens a tab; right click doesn't
      const a = e.target.closest?.("a[href]");
      if (!a) return;
      const id = splitAppStore && a.dataset.stat === "app-store" ? TIKTOK_APP_STORE : a.dataset.stat;
      if (id) {
        const now = Date.now();
        const before = lastClick.get(id);
        if (before === undefined || now - before >= REPEAT_MS) {
          view(); // a click can't come before its page view
          send({ k: "click", l: id, first: lastClick.size === 0, firstLink: before === undefined });
          lastClick.set(id, now);
        }
      }
      // Our own pages: carry the source along in the address, since nothing is
      // stored. Apple: name the campaign (does nothing without a token).
      const url = new URL(a.href);
      const carried = carriedSource(source);
      if (url.origin === location.origin) {
        const samePage = url.pathname === location.pathname && url.hash;
        if (carried && !samePage && pageForPath(url.pathname)) {
          url.searchParams.set("from", carried);
          a.href = url.toString();
        }
      } else if (url.hostname === "apps.apple.com") {
        const tagged = appStoreUrl(a.href, source);
        if (tagged !== a.href) a.href = tagged;
      }
    } catch { /* the link still works */ }
  };
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);
}

if (page && location.hostname === HOST && !optedOut && !navigator.webdriver) start();
