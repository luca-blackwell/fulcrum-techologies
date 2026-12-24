// One right address for every page: https, with www, and the name the demo has now.
// Corva lived at /demo/ until December 23, 2026. Links, QR codes and phones still
// point there, so those addresses move along with everything that follows them.
// (Browsers carry the part after # over by themselves.)
//
// Cloudflare only asks this code about the paths under run_worker_first in
// wrangler.jsonc: the pages. A new page needs a line there too.
const WWW = 'www.fulcrum.contact';

// Demos that are not on show for now. Their code stays in public/, their pages lead to
// the demos on the homepage. To bring one back, take it out of this list and put its
// card on the homepage and its pages in the sitemap again (see the README).
const HIDDEN = /^\/(lineshaft|atlas)(\/(how-its-built|approve|report))?\/?(index\.html)?$/;

/** The page to show instead of a hidden demo, or null. Temporary, so browsers must not remember it. */
export const hidden = (url) => (HIDDEN.test(url.pathname) ? '/#work' : null);

/** Where this request should go instead, or null when it is already right. */
export function rightAddress(url) {
  const to = new URL(url), old = to.pathname.match(/^\/demo(\/.*)?$/);
  if (old) to.pathname = `/corva${old[1] || '/'}`;
  if (to.hostname === WWW || to.hostname === 'fulcrum.contact') { to.hostname = WWW; to.protocol = 'https:'; to.port = ''; }
  return to.href === url.href ? null : to.href;
}
