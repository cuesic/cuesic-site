/**
 * Is this TikTok's own browser, on an iPhone or iPad? It doesn't open App Store
 * links. TikTok can rename itself at any time; then this is false and
 * everything works as if this file weren't here. Android is left out: the app
 * is iPhone only.
 */
export function inTikTok(userAgent) {
  return /iPhone|iPad|iPod/.test(userAgent ?? "") && /musical_?ly|trill_|BytedanceWebview|TikTok/i.test(userAgent);
}
