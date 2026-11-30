// Website analytics, server side: what is accepted. Pure helpers (no
// Cloudflare APIs) so tests/siteStats.test.mjs runs them under Node.
import { PAGES, resolveSource } from "../../stats/catalog.js";

export const MAX_BODY_BYTES = 512;

// Bots that say so. Read for this one check and never stored. A bot that
// copies a real browser's user agent gets through.
const BOT = /bot\b|bot\/|crawl|spider|slurp|preview|externalhit|facebookcatalog|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python|node-fetch|axios|okhttp|go-http|java\//i;

export function isBot(userAgent) {
  return !userAgent || BOT.test(userAgent);
}

export function optedOut(headers) {
  return headers.get("Sec-GPC") === "1" || headers.get("DNT") === "1";
}

const optional = (v, type) => v === undefined || typeof v === type;

/** The event as it will be stored (names from catalog.js only), or null. */
export function parseEvent(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { k, p, l, from, ref, internal, visit, first, firstLink } = raw;
  if (k !== "view" && k !== "click") return null;
  if (typeof p !== "string" || !Object.hasOwn(PAGES, p)) return null;
  if (k === "click" && (typeof l !== "string" || !PAGES[p].links.includes(l))) return null;
  if (![from, ref].every((v) => optional(v, "string") && (v ?? "").length <= 100)) return null;
  if (![internal, visit, first, firstLink].every((v) => optional(v, "boolean"))) return null;
  const click = k === "click";
  return {
    kind: k,
    page: p,
    link: click ? l : null,
    source: resolveSource({ from, ref, internal: internal === true }),
    visit: !click && visit === true && internal !== true,
    first: click && first === true,
    firstOnLink: click && firstLink === true,
  };
}

/** The body as text, or null if it is over the limit, whatever Content-Length says. */
export async function readLimited(request, limit = MAX_BODY_BYTES) {
  if (Number(request.headers.get("Content-Length") ?? 0) > limit) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
