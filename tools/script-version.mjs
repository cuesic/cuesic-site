// Run after changing anything in stats/ or tiktok/:  node tools/script-version.mjs
//
// Browsers and Cloudflare keep scripts for up to 4 hours, but never the pages.
// So the pages and the scripts' own imports ask for script.js?v=<version>. The
// version comes from what is in the files, and all of them share it, so a
// browser never mixes old and new ones. tests/siteStats.test.mjs fails if it
// is out of date.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");

export const SCRIPTS = ["stats", "tiktok"].flatMap((d) => readdirSync(new URL(`${d}/`, ROOT)).filter((f) => f.endsWith(".js")).map((f) => `${d}/${f}`)).sort();
export const PAGE_FILES = readdirSync(ROOT, { recursive: true }).map((f) => String(f).replaceAll("\\", "/"))
  .filter((f) => f.endsWith(".html") && !f.split("/").includes("node_modules")).sort();

const IN_SCRIPT = /(from "\.{1,2}\/[^"?]+\.js)(?:\?v=[^"]*)?"/g;
const IN_PAGE = /(src="\/(?:stats|tiktok)\/[^"?]+\.js)(?:\?v=[^"]*)?"/g;

/** Worked out without the versions themselves, so writing it doesn't change it. */
export function scriptVersion() {
  const hash = createHash("sha256");
  for (const f of SCRIPTS) hash.update(`${f}\n${read(f).replace(IN_SCRIPT, '$1"')}\n`);
  return hash.digest("hex").slice(0, 8);
}

/** Each file that uses the scripts, as it is and as it should be. */
export function stamped(version = scriptVersion()) {
  return [...SCRIPTS.map((f) => [f, IN_SCRIPT]), ...PAGE_FILES.map((f) => [f, IN_PAGE])]
    .map(([file, pattern]) => ({ file, now: read(file), want: read(file).replace(pattern, `$1?v=${version}"`) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const changed = stamped().filter((f) => f.now !== f.want);
  for (const { file, want } of changed) writeFileSync(new URL(file, ROOT), want);
  console.log(`version ${scriptVersion()}: ${changed.length} file(s) updated`);
}
