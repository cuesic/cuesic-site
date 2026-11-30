// On /links and /applinks: TikTok's browser doesn't open the App Store (checked
// on 30 Nov 2026), so a tap on an App Store link there also shows how to get to
// it. The link itself is left alone, in case TikTok starts opening it. Nothing
// happens in any other browser. Works without the website statistics.
import { inTikTok } from "./detect.js?v=3a910513";

const STYLE = `
  .tt-help {
    width: calc(100% - 24px); max-width: 440px; margin: auto auto max(12px, env(safe-area-inset-bottom));
    max-height: calc(100dvh - 24px); overflow-y: auto; padding: 24px 20px 20px; border-radius: 24px;
    color: var(--ink); background: var(--card); border: 1px solid rgba(203, 108, 230, .35);
    box-shadow: 0 14px 44px rgba(203, 108, 230, .28); font: inherit;
  }
  .tt-help::backdrop { background: rgba(0, 0, 0, .65); }
  .tt-help h2 { margin: 0 0 6px; color: var(--ink); font-size: 20px; font-weight: 800; letter-spacing: -.02em; line-height: 1.25; text-transform: none; }
  .tt-help p { margin: 0; color: var(--muted); font-size: 15px; line-height: 1.5; }
  .tt-help ol { list-style: none; margin: 18px 0; padding: 0; display: grid; gap: 12px; counter-reset: step; }
  .tt-help li { display: flex; align-items: center; gap: 12px; font-size: 16px; line-height: 1.4; counter-increment: step; }
  .tt-help li::before {
    content: counter(step); flex-shrink: 0; width: 32px; height: 32px; border-radius: 10px;
    display: grid; place-items: center; background: rgba(203, 108, 230, .16); color: var(--brand-hi); font-size: 15px; font-weight: 800;
  }
  .tt-help b { color: var(--ink); font-weight: 700; }
  .tt-help button {
    width: 100%; min-height: 50px; margin-top: 20px; border: 0; border-radius: 16px; cursor: pointer;
    color: #0b0b0d; font: inherit; font-size: 16px; font-weight: 700;
    background: linear-gradient(110deg, var(--brand-hi) 0%, var(--brand) 45%, #a35ae8 100%);
  }
  .tt-help button:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  @media (prefers-reduced-motion: no-preference) {
    .tt-help[open] { animation: tt-rise .35s var(--ease) both; }
    @keyframes tt-rise { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
  }`;

const HTML = `
  <h2 id="tt-help-title">TikTok may block the App Store</h2>
  <p>You can still get Cuesic in two quick steps:</p>
  <ol>
    <li><span>Tap <b>•••</b> or the share icon, then <b>Open in browser</b></span></li>
    <li><span>Tap the <b>App Store link</b> again</span></li>
  </ol>
  <p>Or search for <b>Cuesic</b> in the App Store.</p>
  <button type="button">Got it</button>`;

let dialog;
function build() {
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.append(style);
  dialog = document.createElement("dialog");
  dialog.className = "tt-help";
  dialog.setAttribute("aria-labelledby", "tt-help-title");
  dialog.innerHTML = HTML;
  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  // A tap outside the message. A tap inside its padding also targets the dialog, so check where it was.
  dialog.addEventListener("click", (e) => {
    const r = dialog.getBoundingClientRect();
    if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dialog.close();
  });
  document.body.append(dialog);
}

if (inTikTok(navigator.userAgent) && typeof HTMLDialogElement === "function") {
  document.addEventListener("click", (e) => {
    try {
      const a = e.target.closest?.("a[href]");
      if (!a || new URL(a.href).hostname !== "apps.apple.com") return;
      // "Open in browser" opens this address. again=1 (the same for everyone,
      // so not an ID) tells stats/client.js it isn't another visit.
      const here = new URL(location.href);
      here.searchParams.set("again", "1");
      history.replaceState(history.state, "", here);
      if (!dialog) build();
      if (!dialog.open) dialog.showModal();
    } catch { /* the link still works */ }
  });
}
